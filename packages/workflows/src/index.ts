import {
  expandContributions,
  serviceKey,
  type DescribedField,
  type DiscoveredFile,
} from '@bitakit/core';
import type { ServerServices } from '@bitakit/core/server';
import type { ZodType } from 'zod';
import type { WorkflowGraph } from './graph.js';
import type { Workflows } from './server/services/engine.js';

// Workflows: what should happen when something happens. A trigger starts a run (by hand, on a
// schedule, an app event, an integration's event); steps follow it along their ways out
// (a condition's yes / no). Steps and triggers are server files of any plugin:
// `server/contributions/workflow-steps/<name>.ts` and `workflow-triggers/<name>.ts`. This entry is
// browser-safe: the shapes, the file kinds and the keys.

export * from './graph.js';
export { workflowCanvasView } from './canvas.js';
export * from './path.js';
export * from './schedule.js';
export type { Workflows, WorkflowRunFilter } from './server/services/engine.js';
/** The engine: `getService(services, workflows)`. */
export const workflows = serviceKey<Workflows>('workflows.engine');
/** The permission that manages an organization's workflows: edit, publish, run, look at runs. */
export const manageWorkflows = { workflows: ['manage'] } as const;

export const workflowLimits = {
  /** Steps one run walks at most. */
  stepsPerRun: 200,
  /** The data that starts a run, in characters of JSON. */
  input: 100_000,
  /** One step's result, in bytes of JSON. */
  output: 2_000_000,
  /** One step's time, in milliseconds; a reusable flow's whole run is one step of its caller. */
  stepTime: 60_000,
  /** Reusable flows inside reusable flows, at most. */
  nesting: 5,
  /** A graph with its reusable flows pinned, in characters of JSON. */
  pinned: 1_000_000,
  /** Items a for-each runs its flow for, at most. */
  items: 100,
} as const;

/** The built-in triggers and steps. */
export const builtIn = {
  manual: 'workflows.manual',
  schedule: 'workflows.schedule',
  /** Runs a reusable flow and goes on with its result. */
  call: 'workflows.call',
  /** Runs a reusable flow for each item of a list. */
  forEach: 'workflows.for-each',
} as const;

/** A use of a reusable flow: its id, the version chosen, and whether it follows the latest published version (absent = yes). */
export type WorkflowFlowReference = { id: string; revision: number; latest?: boolean };

/** What a step gets when it runs. */
export type WorkflowStepContext<Settings = Record<string, unknown>> = {
  /** Its settings, with values taken from earlier steps filled in, checked by its `settings`. */
  settings: Settings;
  /** The data that started the run. */
  data: Record<string, unknown>;
  /** Earlier steps' results, by block id. */
  steps: Record<string, unknown>;
  /**
   * Everything a reference in this step may read: the data's fields, `steps`, `run`, `workflow`
   * and the app's own values (`workflowSources`) – for a step that fills in values of its own.
   */
  sources: Record<string, unknown>;
  run: { id: string; workflowId: string; revision: number; startedAt: string };
  /** Whose run it is: the organization. */
  ownerId: string;
  /** The same for every try of this step in this run: an outside service can tell a repeat by it. */
  key: string;
  /**
   * A test run (a person tries the draft, replays a run, or the workflow is published to run as a
   * test): a step with an effect outside – an email, a payment, a change of data – shows what it
   * would do in its result instead of doing it.
   */
  test: boolean;
  /** Whom the run acts for: who started it, else who published the version that runs; none for neither. */
  actorId: string | null;
  /** Aborted when the step runs out of time or the server stops. */
  signal: AbortSignal;
  /** The server's services, as an operation gets them. */
  services: ServerServices;
};
/**
 * The app's own values every run's references may read besides its data, `steps`, `run` and
 * `workflow` (its settings, say), read once per run by the service an app provides under this
 * key. They win over the run's data of the same name.
 */
export type WorkflowSources = {
  read(run: {
    ownerId: string;
    workflowId: string;
    runId: string;
    actorId: string | null;
    test: boolean;
    /** The data the run started with. */
    data: Record<string, unknown>;
  }): Record<string, unknown> | Promise<Record<string, unknown>>;
};
export const workflowSources = serviceKey<WorkflowSources>('workflows.sources');
/**
 * The app's word on whether an owner's workflows start on their own now, by the service an app
 * provides under this key (none: always). A paused owner's events start nothing and its schedules
 * skip their slots, keeping their next one; nothing is deleted. Starts by hand are the app's to
 * refuse.
 */
export type WorkflowOwners = { paused(ownerId: string): boolean | Promise<boolean> };
export const workflowOwners = serviceKey<WorkflowOwners>('workflows.owners');
/** A step's result and the way it leaves by (its first way when none is named). */
export type WorkflowStepResult = { output?: Record<string, unknown>; way?: string } | void;

/** A step: `server/contributions/workflow-steps/<name>.ts`, its id is `<plugin>.<name>`. */
export type WorkflowStepDefinition<Settings = any> = {
  readonly kind: 'workflow-step';
  /** English, for the list a person picks steps from: "Send an email". */
  label: string;
  description?: string;
  /** Its settings: a zod object; each field may carry `.meta({ title, description, placeholder })`. */
  settings?: ZodType<Settings>;
  /**
   * Its ways out with their labels, in order: `{ yes: 'Yes', no: 'No' }`. Default
   * `{ next: 'Next' }`; `{}` ends the run. Ways that depend on a block's own values (a switch's
   * cases) come from a function of those values.
   */
  ways?: Record<string, string> | ((values: Record<string, unknown>) => Record<string, string>);
  /** Services it needs (`email.mailer`): without them it is not offered and does not run. */
  requires?: readonly string[];
  /**
   * It must not happen twice, and nobody could tell a repeat by its `key`: an email, a payment.
   * When the server stops in the middle of it, the run ends there and says that it may be done
   * already. Without this the step runs again on the run's next try. A test run is not bound by it.
   */
  once?: boolean;
  run(context: WorkflowStepContext<Settings>): WorkflowStepResult | Promise<WorkflowStepResult>;
};
export function defineWorkflowStep<Settings = Record<string, unknown>>(
  definition: Omit<WorkflowStepDefinition<Settings>, 'kind'>,
): WorkflowStepDefinition<Settings> {
  return { ...definition, kind: 'workflow-step' };
}
export const isWorkflowStep = (value: unknown): value is WorkflowStepDefinition =>
  !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'workflow-step';

/** Who an event's runs belong to, what tells a repeat, and the data the runs start from. */
export type WorkflowStart = { owner: string; key: string; data: Record<string, unknown> };
/**
 * A trigger: `server/contributions/workflow-triggers/<name>.ts`, its id is `<plugin>.<name>`. An
 * app event starts the published, active workflows of its owner that begin with this trigger.
 */
export type WorkflowTriggerDefinition<Settings = any, Data = any> = {
  readonly kind: 'workflow-trigger';
  label: string;
  description?: string;
  /** The app event: `orders.paid`. */
  event: string;
  /** What a workflow may narrow it to: a zod object. */
  settings?: ZodType<Settings>;
  /** None: this event starts nothing. The same `key` twice starts a workflow once. */
  start(data: Data): WorkflowStart | null | undefined;
  /** Whether a workflow with these settings starts from it; default: always. */
  matches?(settings: Settings, data: Record<string, unknown>): boolean;
  /**
   * Fills in what the runs start from (a record the event names, say), once per event and only
   * when a workflow starts from it; none: nothing starts.
   */
  load?(
    data: Record<string, unknown>,
    context: { owner: string; services: ServerServices },
  ): Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
  requires?: readonly string[];
};
export function defineWorkflowTrigger<Settings = Record<string, unknown>, Data = any>(
  definition: Omit<WorkflowTriggerDefinition<Settings, Data>, 'kind'>,
): WorkflowTriggerDefinition<Settings, Data> {
  return { ...definition, kind: 'workflow-trigger' };
}
export const isWorkflowTrigger = (value: unknown): value is WorkflowTriggerDefinition =>
  !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'workflow-trigger';

export type DiscoveredWorkflowStep = {
  id: string;
  plugin: string;
  definition: WorkflowStepDefinition;
};
export type DiscoveredWorkflowTrigger = {
  id: string;
  plugin: string;
  definition: WorkflowTriggerDefinition;
};
const idOf = (module: string, path: readonly string[]) =>
  [module, path.join('-')].filter(Boolean).join('.');
export function discoverWorkflowSteps(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredWorkflowStep[] {
  return expandContributions(files, isWorkflowStep).map(({ value, path }) => ({
    id: idOf(module, path),
    plugin: module,
    definition: value as WorkflowStepDefinition,
  }));
}
export function discoverWorkflowTriggers(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredWorkflowTrigger[] {
  return expandContributions(files, isWorkflowTrigger).map(({ value, path }) => ({
    id: idOf(module, path),
    plugin: module,
    definition: value as WorkflowTriggerDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'workflow-steps': DiscoveredWorkflowStep;
    'workflow-triggers': DiscoveredWorkflowTrigger;
  }
}

/** A trigger or a step as the screens offer it. */
export type WorkflowCatalogEntry = {
  id: string;
  label: string;
  description: string | null;
  fields: DescribedField[];
  /** A step's ways out, in order; none for a trigger or a last step. */
  ways: { id: string; label: string }[];
};
export type WorkflowCatalog = { triggers: WorkflowCatalogEntry[]; steps: WorkflowCatalogEntry[] };

export type WorkflowRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type WorkflowSummary = {
  id: string;
  /** `component`: a reusable flow other workflows call; it has no trigger of its own. */
  kind: 'workflow' | 'component';
  name: string;
  description: string;
  /** How lists show it: names the app chooses ("" for none). */
  icon: string;
  color: string;
  enabled: boolean;
  /** The draft's number; every change of the steps adds one. */
  revision: number;
  /** The revision that runs; 0: never published. */
  publishedRevision: number;
  /** The label of the trigger it starts with. */
  trigger: string | null;
  lastRun: { status: WorkflowRunStatus; at: string } | null;
  version: number;
  createdById: string;
  updatedById: string;
  createdAt: string;
  updatedAt: string;
};
export type WorkflowView = WorkflowSummary & {
  /** The draft. */
  graph: WorkflowGraph;
  publishedAt: string | null;
  /** Who published the version that runs: its runs act for them. */
  publishedById: string;
  /** The published version starts by hand ("Run now"). */
  manual: boolean;
};
export type WorkflowRunView = {
  id: string;
  workflowId: string;
  revision: number;
  trigger: string;
  status: WorkflowRunStatus;
  error: string | null;
  mode: 'live' | 'test';
  startedById: string | null;
  actorId: string | null;
  /** The run whose step called this reusable flow. */
  parentId: string | null;
  replayOfId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
export type WorkflowStepView = {
  block: string;
  definition: string;
  label: string;
  status: 'running' | 'succeeded' | 'failed';
  input: unknown;
  output: unknown;
  way: string | null;
  error: string | null;
  attempts: number;
  startedAt: string;
  finishedAt: string | null;
};
export type WorkflowRunDetails = WorkflowRunView & {
  input: unknown;
  steps: WorkflowStepView[];
  /** The graph the run walked, its reusable flows pinned. */
  graph: WorkflowGraph | null;
};
/** One published version of a workflow. */
export type WorkflowVersionView = { revision: number; publishedAt: string; publishedById: string };
/** The event `workflows.finished`: a run of its own (no reusable flow's) ended. */
export type WorkflowFinished = {
  ownerId: string;
  workflowId: string;
  name: string;
  runId: string;
  status: 'succeeded' | 'failed' | 'cancelled';
  error: string | null;
  mode: 'live' | 'test';
  actorId: string | null;
};
