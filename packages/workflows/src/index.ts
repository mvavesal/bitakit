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
export * from './path.js';
export type { Workflows } from './server/services/engine.js';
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
  output: 256 * 1024,
  /** One step's time, in milliseconds. */
  stepTime: 60_000,
} as const;

/** The built-in triggers and steps. */
export const builtIn = {
  manual: 'workflows.manual',
  schedule: 'workflows.schedule',
} as const;

/** What a step gets when it runs. */
export type WorkflowStepContext<Settings = Record<string, unknown>> = {
  /** Its settings, with values taken from earlier steps filled in, checked by its `settings`. */
  settings: Settings;
  /** The data that started the run. */
  data: Record<string, unknown>;
  /** Earlier steps' results, by block id. */
  steps: Record<string, unknown>;
  run: { id: string; workflowId: string; revision: number; startedAt: string };
  /** Whose run it is: the organization. */
  ownerId: string;
  /** The same for every try of this step in this run: an outside service can tell a repeat by it. */
  key: string;
  /** Aborted when the step runs out of time or the server stops. */
  signal: AbortSignal;
  /** The server's services, as an operation gets them. */
  services: ServerServices;
};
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
  /** Its ways out with their labels, in order: `{ yes: 'Yes', no: 'No' }`. Default `{ next: 'Next' }`; `{}` ends the run. */
  ways?: Record<string, string>;
  /** Services it needs (`email.mailer`): without them it is not offered and does not run. */
  requires?: readonly string[];
  run(
    context: WorkflowStepContext<Settings>,
  ): WorkflowStepResult | Promise<WorkflowStepResult>;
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
  requires?: readonly string[];
};
export function defineWorkflowTrigger<Settings = Record<string, unknown>, Data = any>(
  definition: Omit<WorkflowTriggerDefinition<Settings, Data>, 'kind'>,
): WorkflowTriggerDefinition<Settings, Data> {
  return { ...definition, kind: 'workflow-trigger' };
}
export const isWorkflowTrigger = (value: unknown): value is WorkflowTriggerDefinition =>
  !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'workflow-trigger';

export type DiscoveredWorkflowStep = { id: string; plugin: string; definition: WorkflowStepDefinition };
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
  name: string;
  description: string;
  enabled: boolean;
  /** The draft's number; every change of the steps adds one. */
  revision: number;
  /** The revision that runs; 0: never published. */
  publishedRevision: number;
  /** The label of the trigger it starts with. */
  trigger: string | null;
  lastRun: { status: WorkflowRunStatus; at: string } | null;
  version: number;
  updatedAt: string;
};
export type WorkflowView = WorkflowSummary & {
  /** The draft. */
  graph: WorkflowGraph;
  publishedAt: string | null;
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
  startedById: string | null;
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
export type WorkflowRunDetails = WorkflowRunView & { input: unknown; steps: WorkflowStepView[] };
