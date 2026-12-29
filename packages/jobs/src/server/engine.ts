import { validate, type ContributionInstallerContext } from '@bitakit/core';
import { backoffMs, retryOf, type JobDefinition } from '../index.js';

export { backoffMs, retryOf };

/** A row of the table `Job`, as the engine reads it. */
export type JobRow = {
  id: string;
  ownerId: string;
  name: string;
  key: string;
  lane: string;
  input: unknown;
  status: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  createdAt: Date;
  finishedAt: Date | null;
};
type Where = Record<string, unknown>;
/** What the engine asks of the table. Any ZenStack client's `job` fits. */
export type JobRows = {
  findMany(args: {
    where: Where;
    orderBy?: unknown;
    take?: number;
    select?: unknown;
  }): Promise<JobRow[]>;
  findFirst(args: { where: Where; select?: unknown }): Promise<JobRow | null>;
  createMany(args: { data: Record<string, unknown>[] }): Promise<{ count: number }>;
  updateMany(args: { where: Where; data: Record<string, unknown> }): Promise<{ count: number }>;
  deleteMany(args: { where: Where }): Promise<{ count: number }>;
};
/** A job and the plugin it came from: the job runs with that plugin's services and config. */
export type RegisteredJob = {
  definition: JobDefinition<any>;
  owner: Pick<ContributionInstallerContext, 'services' | 'config' | 'events' | 'settings'>;
};
export type EngineOptions = {
  /** How long a taken row is this worker's. A job that runs longer may start twice, unless `long`. */
  leaseMs: number;
  /** Rows read per look. */
  batch: number;
  /** Lanes worked on at the same time. */
  parallel: number;
};
export const engineDefaults: EngineOptions = { leaseMs: 60_000, batch: 20, parallel: 8 };

type Outcome =
  | { ok: true }
  | {
      ok: false;
      error: string;
      permanent: boolean;
      /** When it is tried again, if it is. */ retryAt?: Date;
    };
const short = (error: unknown) =>
  (error instanceof Error ? error.message : 'Unknown error').slice(0, 160);
const givesUp = (error: unknown) =>
  !!error && typeof error === 'object' && 'giveUp' in error && error.giveUp === true;

/**
 * Takes due rows over and runs their jobs.
 *
 * - Take over: one compare-and-set on the row (still pending, due, not taken) sets the lease and
 *   counts the try. Only one worker wins. A worker that dies leaves a lease that runs out, and the
 *   row is due again. A `long` job's lease starts again and again while it runs.
 * - Rows without a lane run first, one after another, oldest first.
 * - Rows with a lane: up to `parallel` lanes at the same time, one row at a time per lane, in
 *   order. A lane whose row fails stops for this round and its other due rows wait for the first
 *   retry delay too, with no try counted: a target that is down costs one try per delay, not one
 *   per waiting row, and holds up nobody else.
 * - A failed row waits (`backoffMs`) and is tried again, up to its `maxAttempts`; then it is dead.
 *   `GiveUp` and an input that does not fit end it at once.
 * - Rows of a job nobody registered (its plugin is off) are left alone.
 */
export class JobEngine {
  constructor(
    private readonly rows: () => JobRows,
    private readonly jobs: ReadonlyMap<string, RegisteredJob>,
    private readonly worker: string,
    private readonly signal: AbortSignal,
    private readonly options: EngineOptions = engineDefaults,
  ) {}

  /** Runs due rows until none is left; answers how many this worker ran. */
  async drain(now: () => Date = () => new Date()): Promise<number> {
    let done = 0;
    for (;;) {
      if (this.signal.aborted || !this.jobs.size) return done;
      const ran = (await this.single(now)) + (await this.lanes(now));
      done += ran;
      if (!ran) return done;
    }
  }

  private due(at: Date): Where {
    return {
      status: 'pending',
      name: { in: [...this.jobs.keys()] },
      nextAttemptAt: { lte: at },
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: at } }],
    };
  }
  private readonly order = [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }];

  private async single(now: () => Date): Promise<number> {
    let done = 0;
    for (;;) {
      const rows = await this.rows().findMany({
        where: { ...this.due(now()), lane: '' },
        orderBy: this.order,
        take: this.options.batch,
      });
      let ran = 0;
      for (const row of rows) {
        if (this.signal.aborted) return done + ran;
        if (await this.take(row, now())) {
          await this.run(row, now);
          ran++;
        }
      }
      done += ran;
      if (!ran) return done;
    }
  }

  /** One round over the lanes with the oldest due rows. */
  private async lanes(now: () => Date): Promise<number> {
    const lanes: string[] = [];
    while (lanes.length < this.options.parallel) {
      const rows = await this.rows().findMany({
        where: { ...this.due(now()), lane: { notIn: ['', ...lanes] } },
        orderBy: this.order,
        take: this.options.batch,
        select: { lane: true },
      });
      for (const row of rows)
        if (!lanes.includes(row.lane) && lanes.length < this.options.parallel) lanes.push(row.lane);
      if (rows.length < this.options.batch) break;
    }
    const counts = await Promise.all(
      lanes.map(async (lane) => {
        const rows = await this.rows().findMany({
          where: { ...this.due(now()), lane },
          orderBy: this.order,
          take: this.options.batch,
        });
        let ran = 0;
        for (const row of rows) {
          if (this.signal.aborted) break;
          if (!(await this.take(row, now()))) continue;
          const outcome = await this.run(row, now);
          ran++;
          if (outcome.ok || outcome.permanent) continue;
          // The rest of the lane waits until just after the failed row's next try, so the lane
          // keeps its order.
          const at = now();
          const wait = backoffMs(retryOf(this.jobs.get(row.name)?.definition), 1);
          const next = outcome.retryAt ?? new Date(at.getTime() + wait);
          await this.rows().updateMany({
            where: { ...this.due(at), lane },
            data: { nextAttemptAt: new Date(next.getTime() + 1) },
          });
          break;
        }
        return ran;
      }),
    );
    return counts.reduce((sum, count) => sum + count, 0);
  }

  /** Compare-and-set: still pending, due and not taken → ours, the try counted. */
  private async take(row: JobRow, at: Date): Promise<boolean> {
    const result = await this.rows().updateMany({
      where: {
        id: row.id,
        status: 'pending',
        attempts: row.attempts,
        nextAttemptAt: { lte: at },
        OR: [{ leaseUntil: null }, { leaseUntil: { lt: at } }],
      },
      data: {
        leaseOwner: this.worker,
        leaseUntil: new Date(at.getTime() + this.options.leaseMs),
        attempts: { increment: 1 },
      },
    });
    return result.count === 1;
  }

  private async run(row: JobRow, now: () => Date): Promise<Outcome> {
    const attempt = row.attempts + 1;
    const found = this.jobs.get(row.name);
    const long = found?.definition.long === true;
    // The row while it is this worker's; a long job's only while this try of it counts. (Any other
    // job may run twice in one process, and the first one to end finishes it.)
    const mine = { id: row.id, leaseOwner: this.worker, ...(long ? { attempts: attempt } : {}) };
    const lost = new AbortController();
    const hold = async () => {
      const held = await this.rows().updateMany({
        where: mine,
        data: { leaseUntil: new Date(now().getTime() + this.options.leaseMs) },
      });
      if (!held.count) lost.abort(new Error('Another worker has this job now.'));
    };
    // Three times per lease, so one that fails (the database is away) loses nothing.
    const holding = long
      ? setInterval(() => void hold().catch(() => undefined), this.options.leaseMs / 3)
      : undefined;
    holding?.unref?.();
    let outcome: Outcome;
    try {
      if (!found) throw new Error('Nobody runs this job.');
      const { definition, owner } = found;
      let input = row.input ?? undefined;
      if (definition.input) {
        try {
          input = await validate(definition.input, input);
        } catch (error) {
          throw Object.assign(new Error(`The input does not fit: ${short(error)}`), {
            giveUp: true,
          });
        }
      }
      await definition.execute({
        services: owner.services,
        config: owner.config,
        events: owner.events,
        settings: owner.settings,
        input,
        signal: long ? AbortSignal.any([this.signal, lost.signal]) : this.signal,
        job: {
          id: row.id,
          name: row.name,
          key: row.key,
          owner: row.ownerId,
          attempt,
          createdAt: row.createdAt,
        },
      });
      outcome = { ok: true };
    } catch (error) {
      outcome = { ok: false, error: short(error), permanent: givesUp(error) };
    } finally {
      clearInterval(holding);
    }
    const final = outcome.ok || outcome.permanent || attempt >= row.maxAttempts;
    const at = now();
    const retryAt = final
      ? undefined
      : new Date(at.getTime() + backoffMs(retryOf(found?.definition), attempt));
    if (!outcome.ok && retryAt) outcome.retryAt = retryAt;
    // Only while the lease is still ours: a worker that lost it (it stood still for longer than
    // the lease) writes nothing.
    await this.rows().updateMany({
      where: mine,
      data: {
        leaseOwner: null,
        leaseUntil: null,
        lastError: outcome.ok ? null : outcome.error,
        ...(final
          ? { status: outcome.ok ? 'done' : 'dead', finishedAt: at }
          : { nextAttemptAt: retryAt }),
      },
    });
    return outcome;
  }
}
