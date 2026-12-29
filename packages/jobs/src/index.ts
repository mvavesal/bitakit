import {
  expandContributions,
  serviceKey,
  type ContributionInstallerContext,
  type DiscoveredFile,
  type InputSchema,
} from '@bitakit/core';
import type { JobQueue } from './server/services/queue.js';

export type { AddOptions, FoundJob, JobQueue, JobTable } from './server/services/queue.js';
/** The queue: `getService(services, jobs).add(tx, 'notes.remind', { noteId })`. */
export const jobs = serviceKey<JobQueue>('jobs.queue');

/** Generation fills this map with every job of the app, by its name (`<plugin>.<file>`). */
export interface JobMap {}
/** The name of a job. Generation suggests the known ones; a name may also arrive at runtime. */
export type JobName = Extract<keyof JobMap, string> | (string & {});
/** What the job called `Name` takes as input. */
export type JobInput<Name extends string> = Name extends keyof JobMap
  ? JobMap[Name] extends JobDefinition<infer Input>
    ? Input
    : unknown
  : unknown;

/**
 * How often and how far apart a failed job is tried again: `attempts` tries in all, the wait
 * after try n is `delayMs · factor^(n-1)`, at most `capMs`, give or take 20 %.
 */
export type JobRetry = { attempts: number; delayMs: number; factor: number; capMs: number };
/** Ten tries, 5 s · 2ⁿ apart, at most 10 minutes: about 40 minutes from the first to the last. */
export const defaultRetry: JobRetry = { attempts: 10, delayMs: 5_000, factor: 2, capMs: 600_000 };

/** The wait after `attempt` failed tries: delay·factor^(attempt-1), capped, give or take 20 %. */
export function backoffMs(
  policy: Pick<JobRetry, 'delayMs' | 'factor' | 'capMs'>,
  attempt: number,
  random: () => number = Math.random,
): number {
  const base = Math.min(policy.delayMs * policy.factor ** Math.max(0, attempt - 1), policy.capMs);
  return Math.round(base * (0.8 + random() * 0.4));
}

/** What a running job knows about its own row. */
export type JobFacts = {
  /** The same for every try of this piece of work: receivers can tell a repeat by it. */
  id: string;
  name: string;
  key: string;
  /** Whose work this is: the owner the row was added for. */
  owner: string;
  /** 1 for the first try. */
  attempt: number;
  createdAt: Date;
};
export type JobContext<Input = unknown> = Pick<
  ContributionInstallerContext,
  'services' | 'config' | 'events' | 'settings'
> & {
  input: Input;
  job: JobFacts;
  /**
   * Aborted when the server stops; a job that ends then is tried again. A `long` one also when
   * another worker has it by now (this one stood still): that worker goes on with it.
   */
  signal: AbortSignal;
};
export type JobDefinition<Input = unknown> = {
  readonly kind: 'job';
  /** Checked before every try; an input that does not fit ends the job at once. */
  input?: InputSchema<Input>;
  retry?: Partial<JobRetry>;
  /**
   * It may take longer than a worker holds a job (`leaseMs`, a minute): this one is held for as
   * long as it runs, so no second worker starts it. Limit the time of whatever it waits for: a
   * job that hangs is held until its server stops.
   */
  long?: boolean;
  /** Return to finish the job. Throw to have it tried again later; throw `GiveUp` to end it. */
  execute(context: JobContext<Input>): void | Promise<void>;
};

/**
 * A job in its own file, `server/contributions/jobs/<name>.ts`: work that runs later and must not
 * be lost. It may run more than once (a try can fail after its work is done), so make it safe to
 * repeat.
 */
export function defineJob<Input>(
  definition: Omit<JobDefinition<Input>, 'kind'> & { input: InputSchema<Input> },
): JobDefinition<Input>;
export function defineJob<Input = unknown>(
  definition: Omit<JobDefinition<Input>, 'kind'>,
): JobDefinition<Input>;
export function defineJob(definition: Omit<JobDefinition<any>, 'kind'>): JobDefinition<any> {
  return { ...definition, kind: 'job' };
}

/** Thrown by a job when trying again cannot help: the job ends as dead at once. */
export class GiveUp extends Error {
  readonly giveUp = true;
  constructor(message: string) {
    super(message);
    this.name = 'GiveUp';
  }
}

export type DiscoveredJob = { id: string; definition: JobDefinition<any> };
const isJob = (value: unknown) =>
  !!value && typeof value === 'object' && 'kind' in value && value.kind === 'job';
export function discoverJobs(files: readonly DiscoveredFile[], module = ''): DiscoveredJob[] {
  return expandContributions(files, isJob).map(({ value, path }) => ({
    id: [module, ...path].filter(Boolean).join('.'),
    definition: value,
  }));
}
type Join<A extends string, B extends string> = A extends '' ? B : B extends '' ? A : `${A}.${B}`;
type Intersection<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never;
type Entries<V, P extends string> = [V] extends [{ kind: 'job' }]
  ? { [K in P]: V }
  : V extends object
    ? Intersection<
        { [K in Extract<keyof V, string>]: Entries<V[K], Join<P, K>> }[Extract<keyof V, string>]
      >
    : {};
export type JobEntry<F, Module extends string> =
  F extends DiscoveredFile<infer V, infer P> ? Entries<V, Join<Module, P>> : {};

declare module '@bitakit/core' {
  interface ContributionMap {
    jobs: DiscoveredJob;
  }
}

/** A job's own retry rule over the default one. */
export const retryOf = (definition?: JobDefinition<any>): JobRetry => ({
  ...defaultRetry,
  ...definition?.retry,
});
