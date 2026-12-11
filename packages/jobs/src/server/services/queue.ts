import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { getService } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { database, type Database } from '@bitakit/data';
import { defaultRetry, type JobDefinition, type JobInput, type JobName } from '../../index.js';
import { engineDefaults, JobEngine, retryOf, type JobRows, type RegisteredJob } from '../engine.js';

/**
 * Where a job row is written: the database of a request (`database.as(ctx)`), a transaction of
 * it, or `trusted`.
 */
export type JobTable = Pick<Database, 'job'>;
export type AddOptions = {
  /**
   * Names the work: one row exists per owner, job and key. Adding the same key again fails; use
   * `addOnce` where that can happen.
   */
  key?: string;
  /** Jobs of one lane run one after another, in the order they were added. */
  lane?: string;
  /** Not before this moment. Default: at once. */
  runAt?: Date;
  /** Tries in all. Default: the job's own `retry.attempts`. */
  attempts?: number;
  /** Whose work it is. Only with `trusted`: a request's database fills it in. */
  owner?: string;
};
/** A stored job, as `find` answers it. */
export type FoundJob = {
  id: string;
  status: 'pending' | 'done' | 'dead';
  attempts: number;
  input: unknown;
  lastError: string | null;
};

const uniqueCodes: unknown[] = [
  'SQLITE_CONSTRAINT_UNIQUE',
  'SQLITE_CONSTRAINT_PRIMARYKEY',
  '23505',
  'ER_DUP_ENTRY',
  1062,
];
const isUniqueError = (error: unknown): boolean =>
  !!error &&
  typeof error === 'object' &&
  (uniqueCodes.includes((error as { dbErrorCode?: unknown }).dbErrorCode) ||
    isUniqueError((error as { cause?: unknown }).cause));
const rowsOf = (db: JobTable) => db.job as unknown as JobRows;
const batch = 500;

/**
 * The queue of work that must not be lost.
 *
 * A plugin describes a job in `server/contributions/jobs/<name>.ts` and adds it here, in the
 * transaction of the change it belongs to. This service keeps a worker running in every server
 * process: it looks for due jobs every few seconds and right after `kick()`.
 */
const queue = defineService(({ services, config, onStart, onStop }) => {
  const data = () => getService(services, database);
  const option = <T>(key: string, fallback: T) => config.plugin.get<T>([key], fallback);
  const jobs = new Map<string, RegisteredJob>();
  const stopping = new AbortController();
  const worker = `${hostname().slice(0, 40)}:${process.pid}:${randomUUID().slice(0, 8)}`;
  const engine = new JobEngine(() => rowsOf(data().trusted), jobs, worker, stopping.signal, {
    leaseMs: option('leaseMs', engineDefaults.leaseMs),
    batch: option('batch', engineDefaults.batch),
    parallel: option('parallel', engineDefaults.parallel),
  });
  let running: Promise<number> | undefined;
  let again = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastSweep = 0;
  let reported = 0;

  /** The worker's own pass: one at a time in this process, one more when asked meanwhile. */
  const pass = (): Promise<number> => {
    if (stopping.signal.aborted) return Promise.resolve(0);
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      let done = 0;
      do {
        again = false;
        done += await engine.drain();
      } while (again && !stopping.signal.aborted);
      return done;
    })().finally(() => {
      running = undefined;
    });
    return running;
  };
  const row = (name: string, input: unknown, options: AddOptions) => ({
    id: randomUUID(),
    name,
    ...(options.key !== undefined ? { key: options.key } : {}),
    ...(options.lane ? { lane: options.lane } : {}),
    ...(input !== undefined && input !== null ? { input } : {}),
    ...(options.runAt ? { nextAttemptAt: options.runAt } : {}),
    ...(options.owner !== undefined ? { ownerId: options.owner } : {}),
    maxAttempts: options.attempts ?? retryOf(jobs.get(name)?.definition).attempts,
  });
  async function removeOld(doneBefore: Date, deadBefore: Date, signal?: AbortSignal) {
    const rows = rowsOf(data().trusted);
    const where = {
      OR: [
        { status: 'done', finishedAt: { lt: doneBefore } },
        { status: 'dead', finishedAt: { lt: deadBefore } },
      ],
    };
    let removed = 0;
    for (;;) {
      signal?.throwIfAborted();
      const ids = (await rows.findMany({ where, select: { id: true }, take: batch })).map(
        (found) => found.id,
      );
      if (!ids.length) return removed;
      removed += (await rows.deleteMany({ where: { id: { in: ids } } })).count;
      if (ids.length < batch) return removed;
    }
  }

  onStart(() => {
    // An app that looks for due jobs itself (its own worker, a cron route) switches the timer off.
    if (!option('timer', true) || process.env.NEXT_PHASE === 'phase-production-build') return;
    const keepDays = option('keepDays', 30);
    const tick = () => {
      void pass()
        .then(async () => {
          if (keepDays <= 0 || Date.now() - lastSweep < 24 * 3600_000) return;
          lastSweep = Date.now();
          const before = new Date(Date.now() - keepDays * 24 * 3600_000);
          await removeOld(before, before, stopping.signal);
        })
        .catch((error: unknown) => {
          // Once a minute at most: a database that is away says so on every look.
          if (stopping.signal.aborted || Date.now() - reported < 60_000) return;
          reported = Date.now();
          console.error(
            '[jobs] Looking for due jobs failed (is the table there? npx bitakit-data migrate):',
            error instanceof Error ? error.message : error,
          );
        });
    };
    timer = setInterval(tick, option('pollMs', 5_000));
    timer.unref?.();
    tick();
  });
  onStop(async () => {
    stopping.abort();
    if (timer) clearInterval(timer);
    await running?.catch(() => undefined);
  });

  return {
    /**
     * Adds a job through `db`, the database or transaction of the change it belongs to: both are
     * kept or neither. Answers the job's id. Call `kick()` after the change is committed to run
     * it at once.
     */
    async add<Name extends JobName>(
      db: JobTable,
      name: Name,
      input?: JobInput<Name>,
      options: AddOptions = {},
    ): Promise<string> {
      const data = row(name, input, options);
      await rowsOf(db).createMany({ data: [data] });
      return data.id;
    },

    /**
     * Like `add` for work that may be asked for twice: with a job of this name and key already
     * stored it adds nothing and answers false. Call it outside a transaction when two callers
     * can race: the one that loses would end its transaction.
     */
    async addOnce<Name extends JobName>(
      db: JobTable,
      name: Name,
      key: string,
      input?: JobInput<Name>,
      options: Omit<AddOptions, 'key'> = {},
    ): Promise<boolean> {
      const owner = options.owner !== undefined ? { ownerId: options.owner } : {};
      if (await rowsOf(db).findFirst({ where: { ...owner, name, key }, select: { id: true } }))
        return false;
      try {
        await rowsOf(db).createMany({ data: [row(name, input, { ...options, key })] });
        return true;
      } catch (error) {
        if (isUniqueError(error)) return false;
        throw error;
      }
    },

    /** Looks for due jobs now. Call it after a change that added one is committed. */
    kick(): Promise<number> {
      return pass();
    },

    /**
     * Runs the due jobs the trusted database reaches right now, in the caller's own context, and
     * answers how many. For an app that looks itself (see `timer`): a cron route on a host
     * without long-lived processes, or an app that keeps its owners' rows in several places and
     * visits each.
     */
    drain(): Promise<number> {
      return stopping.signal.aborted ? Promise.resolve(0) : engine.drain();
    },

    /** Trusted: one stored job by its name and key. */
    async find(name: JobName, key: string, owner: string): Promise<FoundJob | null> {
      const found = await rowsOf(data().trusted).findFirst({
        where: { ownerId: owner, name, key },
      });
      return (
        found && {
          id: found.id,
          status: found.status as FoundJob['status'],
          attempts: found.attempts,
          input: found.input ?? undefined,
          lastError: found.lastError,
        }
      );
    },

    /** Trusted: the keys of the jobs of these names that still wait to be done. */
    async waiting(names: readonly JobName[]): Promise<{ name: string; key: string }[]> {
      const rows = rowsOf(data().trusted);
      const found: { name: string; key: string }[] = [];
      let after: string | undefined;
      for (;;) {
        const page = await rows.findMany({
          where: {
            status: 'pending',
            name: { in: [...names] },
            ...(after ? { id: { gt: after } } : {}),
          },
          select: { id: true, name: true, key: true },
          orderBy: { id: 'asc' },
          take: batch,
        });
        for (const job of page) found.push({ name: job.name, key: job.key });
        if (page.length < batch) return found;
        after = page[page.length - 1]!.id;
      }
    },

    /**
     * Trusted: removes finished jobs, done ones that ended before `done` and dead ones that ended
     * before `dead`; answers how many. The worker's own timer does this once a day (`keepDays`).
     */
    removeFinished(before: { done: Date; dead: Date }, signal?: AbortSignal): Promise<number> {
      return removeOld(before.done, before.dead, signal);
    },

    /** The installer's entry: makes a job known. The returned function takes it away again. */
    register(name: string, definition: JobDefinition<any>, owner: RegisteredJob['owner']) {
      if (jobs.has(name)) throw new Error(`The job "${name}" is declared twice.`);
      if ((definition.retry?.attempts ?? defaultRetry.attempts) < 1)
        throw new Error(`The job "${name}" needs at least one try (retry.attempts).`);
      const entry = { definition, owner };
      jobs.set(name, entry);
      return () => {
        if (jobs.get(name) === entry) jobs.delete(name);
      };
    },
  };
});
export default queue;
/** The queue service, as `getService(services, jobs)` answers it. */
export type JobQueue = ReturnType<(typeof queue)['create']>;
