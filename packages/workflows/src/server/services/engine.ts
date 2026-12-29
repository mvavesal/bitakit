import { randomUUID } from 'node:crypto';
import { Cron } from 'croner';
import {
  describeFields,
  findService,
  getService,
  serviceKey,
  type DescribedField,
  type RequestContext,
} from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import type { IntegrationReceived, Integrations } from '@bitakit/integrations';
import { jobs } from '@bitakit/jobs';
import { z } from 'zod';
import {
  resolveBinding,
  settingsOf,
  valueBinding,
  workflowGraph,
  type WorkflowBlock,
  type WorkflowGraph,
} from '../../graph.js';
import { nextSlot, scheduleSettings } from '../../schedule.js';
import {
  builtIn,
  workflowLimits,
  workflowSources,
  workflowOwners,
  type WorkflowCatalog,
  type WorkflowCatalogEntry,
  type WorkflowFinished,
  type WorkflowRunDetails,
  type WorkflowRunStatus,
  type WorkflowRunView,
  type WorkflowStart,
  type WorkflowStepContext,
  type WorkflowStepDefinition,
  type WorkflowStepResult,
  type WorkflowStepView,
  type WorkflowSummary,
  type WorkflowTriggerDefinition,
  type WorkflowVersionView,
  type WorkflowView,
} from '../../index.js';

// The engine of an organization's workflows. A start (by hand, a schedule's slot, an app event)
// writes the run – pinning the published graph – and its job in one transaction; one start key
// starts a workflow once. The job walks the graph from the trigger along the ways the steps leave
// by and records every step; a finished step never runs again, so a retry after a crash goes on
// where the run stopped. A step's own error ends the run as failed: nothing repeats it by itself.
// Schedules are a chain of jobs, one per slot, keyed by workflow, revision, block and slot.
// A test run (a person tries the draft or replays a run, or the workflow is published to run as a
// test) walks the same way; its steps show what they would do outside instead of doing it. A
// reusable flow (graph kind `component`) has no trigger: a `workflows.call` or `workflows.for-each`
// step runs it inside itself as a run of its own (`parentId`), pinned when the calling run starts.

type WorkflowRow = {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  draft: unknown;
  published: unknown;
  revision: number;
  publishedRevision: number;
  enabled: boolean;
  version: number;
  createdById: string;
  updatedById: string;
  publishedAt: Date | null;
  publishedById: string;
  lastRunStatus: string | null;
  lastRunAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
type RunRow = {
  id: string;
  ownerId: string;
  workflowId: string;
  revision: number;
  graph: unknown;
  trigger: string;
  input: unknown;
  key: string;
  status: string;
  error: string | null;
  mode: string;
  startedById: string | null;
  actorId: string | null;
  parentId: string | null;
  replayOfId: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
};
type StepRow = {
  id: string;
  ownerId: string;
  runId: string;
  block: string;
  definition: string;
  status: string;
  input: unknown;
  output: unknown;
  way: string | null;
  error: string | null;
  attempts: number;
  startedAt: Date;
  finishedAt: Date | null;
};
type VersionRow = {
  id: string;
  ownerId: string;
  workflowId: string;
  revision: number;
  graph: unknown;
  publishedById: string;
  publishedAt: Date;
};
type Table<Row> = {
  findMany(args: object): Promise<Row[]>;
  count(args: object): Promise<number>;
  findFirst(args: object): Promise<Row | null>;
  create(args: { data: object }): Promise<Row>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = {
  workflow: Table<WorkflowRow>;
  workflowRun: Table<RunRow>;
  workflowStep: Table<StepRow>;
  workflowVersion: Table<VersionRow>;
};
type Transactional = { $transaction<T>(work: (tx: unknown) => Promise<T>): Promise<T> };
const tables = (db: unknown) => db as Db;

type ZodLike = {
  safeParse(value: unknown): {
    success: boolean;
    data?: unknown;
    error?: { issues: { path: PropertyKey[]; message: string }[] };
  };
};
type Way = { id: string; label: string };
type TriggerEntry = {
  id: string;
  label: string;
  description: string | null;
  fields: DescribedField[];
  settings?: ZodLike;
  kind: 'manual' | 'schedule' | 'event';
  event?: string;
  start?(data: unknown): WorkflowStart | null | undefined;
  matches?(settings: any, data: Record<string, unknown>): boolean;
  load?: WorkflowTriggerDefinition['load'];
  requires: readonly string[];
};
type StepEntry = {
  id: string;
  label: string;
  description: string | null;
  fields: DescribedField[];
  settings?: ZodLike;
  ways: Way[];
  /** Ways that depend on a block's own values (a switch's cases); instead of `ways`. */
  waysOf?(values: Record<string, unknown>): Way[];
  requires: readonly string[];
  /** Never run twice: a run that stopped in the middle of it ends there. */
  once?: boolean;
  run(context: WorkflowStepContext<any>): WorkflowStepResult | Promise<WorkflowStepResult>;
};
const asWays = (ways: Record<string, string>): Way[] =>
  Object.entries(ways).map(([id, label]) => ({ id, label }));
/** A step's ways out for one block. */
const waysFor = (step: StepEntry, values: Record<string, unknown>) =>
  step.waysOf ? step.waysOf(values) : step.ways;

const runJob = 'workflows.run';
const scheduleJob = 'workflows.schedule';
const integrationsKey = serviceKey<Integrations>('integrations.connections');
const finished = new Set(['succeeded', 'failed', 'cancelled']);
const nameRule = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
const secretName =
  /authorization|cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|session/i;
/** A result as it is kept: fields named like a secret are hidden, in the history and for later steps. */
const kept = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value ?? null, (key, item) => (key && secretName.test(key) ? '[hidden]' : item)),
  );
const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong.';
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const iso = (value: Date | null) => value?.toISOString() ?? null;

/** A use of a reusable flow, as a call or for-each step stores it. */
const flowReference = z.object({
  id: z.string().min(1).max(100),
  revision: z.number().int().positive(),
  latest: z.boolean().optional(),
});
const callSettings = z.object({
  component: flowReference.meta({ title: 'Reusable flow' }),
  bindings: z
    .record(z.string().min(1).max(120), valueBinding)
    .default({})
    .meta({ title: 'Its inputs', description: 'A value for each input the flow names.' }),
});
const forEachSettings = callSettings.extend({
  items: z
    .union([valueBinding, z.array(z.json())])
    .meta({ title: 'Items', description: 'A list, usually from the start or an earlier step.' }),
  maxItems: z.number().int().min(1).max(workflowLimits.items).default(workflowLimits.items).meta({
    title: 'At most',
  }),
});
type CallSettings = z.infer<typeof callSettings>;
type ForEachSettings = z.infer<typeof forEachSettings>;
type Ending = {
  status: 'succeeded' | 'failed' | 'cancelled';
  error: string | null;
  result: unknown;
};

/** A refusal to start or publish, with the sentence a person reads. */
class Refusal extends Error {}
/** A reusable flow could not go on for the app's own reasons (the database is away). */
class Interrupted extends Error {}
const roots = (graph: WorkflowGraph) =>
  graph.blocks.filter((block) => !graph.links.some((link) => link.target === block.id));

const changedMeanwhile = () =>
  new OperationError('CONFLICT', 'Someone changed this workflow meanwhile. Reload and try again.', {
    reason: 'WORKFLOW_CHANGED',
  });
const notFound = () => new OperationError('NOT_FOUND', 'There is no such workflow.');
/** A condition on one field of a run; null: it has no value. */
const fieldCondition = <T extends z.ZodType>(value: T) =>
  z.union([
    z.null(),
    z.strictObject({
      equals: value.nullable().optional(),
      in: z.array(value).max(100).optional(),
      lt: value.optional(),
      lte: value.optional(),
      gt: value.optional(),
      gte: value.optional(),
      contains: z.string().max(200).optional(),
      startsWith: z.string().max(200).optional(),
      endsWith: z.string().max(200).optional(),
    }),
  ]);
const textCondition = fieldCondition(z.string().max(200));
const dateCondition = fieldCondition(z.coerce.date());
/** Which runs a search keeps: conditions on these fields, joined by AND, OR and NOT. */
export type WorkflowRunFilter = {
  AND?: WorkflowRunFilter[];
  OR?: WorkflowRunFilter[];
  NOT?: WorkflowRunFilter | WorkflowRunFilter[];
  status?: z.input<typeof textCondition>;
  mode?: z.input<typeof textCondition>;
  error?: z.input<typeof textCondition>;
  trigger?: z.input<typeof textCondition>;
  revision?: z.input<ReturnType<typeof fieldCondition<z.ZodNumber>>>;
  createdAt?: z.input<typeof dateCondition>;
  startedAt?: z.input<typeof dateCondition>;
  finishedAt?: z.input<typeof dateCondition>;
};
const runFilter: z.ZodType<WorkflowRunFilter> = z.lazy(() =>
  z.strictObject({
    AND: z.array(runFilter).max(20).optional(),
    OR: z.array(runFilter).max(20).optional(),
    NOT: z.union([runFilter, z.array(runFilter).max(20)]).optional(),
    status: textCondition.optional(),
    mode: textCondition.optional(),
    error: textCondition.optional(),
    trigger: textCondition.optional(),
    revision: fieldCondition(z.number().int()).optional(),
    createdAt: dateCondition.optional(),
    startedAt: dateCondition.optional(),
    finishedAt: dateCondition.optional(),
  }),
) as z.ZodType<WorkflowRunFilter>;
const runSorts = {
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
  status: { status: 'asc' },
  '-status': { status: 'desc' },
  revision: { revision: 'asc' },
  '-revision': { revision: 'desc' },
} as const;
const runSearch = z.strictObject({
  workflowId: z.string().min(1).max(120),
  filter: runFilter.optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(Object.keys(runSorts) as [keyof typeof runSorts]).default('-createdAt'),
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});
const day = 86_400_000;
const issuesOf = (error?: { issues: { path: PropertyKey[]; message: string }[] }) =>
  (error?.issues ?? []).map((issue) => ({
    path: issue.path.filter(
      (part): part is string | number => typeof part === 'string' || typeof part === 'number',
    ),
    message: issue.message,
  }));

/** Finishes within `ms` or fails with a readable message. */
const timed = <T>(work: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`The step took longer than ${Math.round(ms / 1000)} seconds.`)),
      ms,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

const create = ({ services, events }: ServerServiceContext) => {
  const fileSteps = new Map<string, StepEntry>();
  const fileTriggers = new Map<string, TriggerEntry>();
  const data = () => getService(services, database);
  const db = () => tables(data().trusted);
  const queue = () => getService(services, jobs);
  const hub = () => findService(services, integrationsKey);
  const has = (id: string) => !!findService(services, serviceKey<unknown>(id));
  const available = (entry: { requires: readonly string[] }) => entry.requires.every(has);
  /** App events by name: a trigger file names its event as text. */
  const listen = events.on as unknown as (
    name: string,
    handler: (event: { data: unknown }) => void | Promise<void>,
  ) => () => void;
  const emit = events.emit as unknown as (name: string, data: unknown) => unknown;

  const manual: TriggerEntry = {
    id: builtIn.manual,
    label: 'Started by hand',
    description: 'Someone starts it with “Run now”.',
    fields: [],
    kind: 'manual',
    requires: [],
  };
  const schedule: TriggerEntry = {
    id: builtIn.schedule,
    label: 'On a schedule',
    description: 'Runs at the times of a schedule.',
    fields: describeFields(scheduleSettings),
    settings: scheduleSettings,
    kind: 'schedule',
    requires: [],
  };
  // With @bitakit/integrations in the app: each service's events start workflows, each of its
  // actions is a step. Found as a neighbour, never required.
  const integrationTriggers = (): TriggerEntry[] =>
    (hub()?.registry() ?? [])
      .filter((item) => item.events.length > 0)
      .map((item) => ({
        id: `integrations.${item.id}`,
        label: `${item.label} sends an event`,
        description: item.description,
        fields: [
          {
            key: 'type',
            label: 'Event',
            description: 'Only this event starts the workflow; none: any of its events.',
            placeholder: 'Any event',
            kind: 'choice' as const,
            choices: item.events.map((event) => ({ value: event.type, label: event.label })),
            secret: false,
            optional: true,
          },
        ],
        kind: 'event' as const,
        start: (received: unknown) => {
          const event = received as IntegrationReceived;
          return event.integration === item.id
            ? {
                owner: event.organizationId,
                key: `${event.integration}:${event.id}`,
                data: {
                  integration: event.integration,
                  type: event.type,
                  id: event.id,
                  data: event.data,
                  receivedAt: event.receivedAt,
                },
              }
            : null;
        },
        matches: (settings: { type?: string } | undefined, given: Record<string, unknown>) =>
          !settings?.type || settings.type === given.type,
        requires: ['integrations.connections'],
      }));
  const integrationSteps = (): StepEntry[] =>
    (hub()?.registry() ?? []).flatMap((item) =>
      item.actions.map((action) => ({
        id: `integrations.${item.id}.${action.id}`,
        label: `${item.label}: ${action.label}`,
        description: action.description,
        fields: action.fields,
        ways: [{ id: 'next', label: 'Next' }],
        requires: ['integrations.connections'],
        // The action gets no key by which the service could tell a repeat.
        once: true,
        // A test shows the action it would take; the service hears nothing.
        run: async ({ settings, ownerId, signal, test }: WorkflowStepContext<any>) => ({
          output: test
            ? { preview: true, integration: item.id, action: action.id, settings }
            : await hub()!.run(ownerId, item.id, action.id, settings, signal),
        }),
      })),
    );
  // The engine runs these two itself (runFlow); their entries describe them.
  const flowStep = (
    id: string,
    label: string,
    description: string,
    settings: ZodLike,
  ): StepEntry => ({
    id,
    label,
    description,
    fields: describeFields(settings as never),
    settings,
    ways: [{ id: 'next', label: 'Next' }],
    requires: [],
    run: () => {
      throw new Error('The engine runs this step.');
    },
  });
  const call = flowStep(
    builtIn.call,
    'Run a reusable flow',
    'Runs one of your reusable flows and goes on with its result.',
    callSettings,
  );
  const forEach = flowStep(
    builtIn.forEach,
    'For each item',
    'Runs a reusable flow for each item of a list, one after the other.',
    forEachSettings,
  );
  const triggers = () => [manual, schedule, ...fileTriggers.values(), ...integrationTriggers()];
  const steps = () => [call, forEach, ...fileSteps.values(), ...integrationSteps()];
  const triggerOf = (id: string) => triggers().find((entry) => entry.id === id);
  const stepOf = (id: string) => steps().find((entry) => entry.id === id);
  const labelOf = (id: string) => (triggerOf(id) ?? stepOf(id))?.label ?? id;
  const catalogEntry = (entry: TriggerEntry | StepEntry): WorkflowCatalogEntry => ({
    id: entry.id,
    label: entry.label,
    description: entry.description,
    fields: entry.fields,
    ways: 'ways' in entry ? entry.ways : [],
  });

  /**
   * The tables as one request sees them: whose rows it reaches is the app's rule (@bitakit/data's
   * owner of a request, by default its organization), never decided here. Every entry point reads
   * its first row through it and goes on with that row's owner.
   */
  const requestTables = (ctx: RequestContext) => {
    if (!ctx.organization)
      throw new OperationError(
        'BAD_REQUEST',
        'Workflows belong to an organization: choose one first.',
      );
    return tables(data().as(ctx));
  };
  /** One workflow of the request's owner. */
  const ownWorkflow = async (ctx: RequestContext, id: string) => {
    const row = await requestTables(ctx).workflow.findFirst({ where: { id } });
    if (!row) throw notFound();
    return row;
  };
  /** One run of the request's owner. */
  const ownRun = async (ctx: RequestContext, id: string) => {
    const row = await requestTables(ctx).workflowRun.findFirst({ where: { id } });
    if (!row) throw new OperationError('NOT_FOUND', 'There is no such run.');
    return row;
  };
  const personOf = (ctx: RequestContext) => (ctx.user as { id?: string } | null)?.id ?? '';
  const graphOf = (value: unknown): WorkflowGraph | null => {
    const parsed = workflowGraph.safeParse(value);
    return parsed.success ? parsed.data : null;
  };
  const triggerBlocks = (graph: WorkflowGraph) =>
    graph.blocks.filter((block) => !!triggerOf(block.definition));

  const summary = (row: WorkflowRow): WorkflowSummary => {
    const graph = graphOf(row.draft);
    const first = graph ? triggerBlocks(graph)[0] : undefined;
    return {
      id: row.id,
      kind: graph?.kind === 'component' ? 'component' : 'workflow',
      name: row.name,
      description: row.description,
      icon: row.icon,
      color: row.color,
      enabled: row.enabled,
      revision: row.revision,
      publishedRevision: row.publishedRevision,
      trigger: first ? labelOf(first.definition) : null,
      lastRun:
        row.lastRunStatus && row.lastRunAt
          ? { status: row.lastRunStatus as WorkflowRunStatus, at: row.lastRunAt.toISOString() }
          : null,
      version: row.version,
      createdById: row.createdById,
      updatedById: row.updatedById,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  };
  const view = (row: WorkflowRow): WorkflowView => {
    const published = graphOf(row.published);
    return {
      ...summary(row),
      graph: graphOf(row.draft) ?? { blocks: [], links: [], groups: [] },
      publishedAt: iso(row.publishedAt),
      publishedById: row.publishedById,
      manual: !!published?.blocks.some((block) => block.definition === builtIn.manual),
    };
  };
  const runView = (row: RunRow): WorkflowRunView => {
    const graph = graphOf(row.graph);
    const block = graph?.blocks.find((item) => item.id === row.trigger);
    return {
      id: row.id,
      workflowId: row.workflowId,
      revision: row.revision,
      trigger: block ? labelOf(block.definition) : row.trigger,
      status: row.status as WorkflowRunStatus,
      error: row.error,
      mode: row.mode === 'test' ? 'test' : 'live',
      startedById: row.startedById,
      actorId: row.actorId,
      parentId: row.parentId,
      replayOfId: row.replayOfId,
      createdAt: row.createdAt.toISOString(),
      startedAt: iso(row.startedAt),
      finishedAt: iso(row.finishedAt),
    };
  };
  const stepView = (row: StepRow): WorkflowStepView => ({
    block: row.block,
    definition: row.definition,
    label: labelOf(row.definition),
    status: row.status as WorkflowStepView['status'],
    input: row.input ?? null,
    output: row.output ?? null,
    way: row.way,
    error: row.error,
    attempts: row.attempts,
    startedAt: row.startedAt.toISOString(),
    finishedAt: iso(row.finishedAt),
  });

  const find = async (ownerId: string, id: string) => {
    const row = await db().workflow.findFirst({ where: { id, ownerId } });
    if (!row) throw notFound();
    return row;
  };
  /** Changes a workflow when nobody changed it since `expectedVersion`. */
  const change = async (row: WorkflowRow, expectedVersion: number, values: object) => {
    if (row.version !== expectedVersion) throw changedMeanwhile();
    const done = await db().workflow.updateMany({
      where: { id: row.id, ownerId: row.ownerId, version: expectedVersion },
      data: { ...values, version: expectedVersion + 1 },
    });
    if (done.count !== 1) throw changedMeanwhile();
    return find(row.ownerId, row.id);
  };

  /** What keeps a draft from running: unknown blocks, missing values, blocks no trigger reaches. */
  const problems = (graph: WorkflowGraph) => {
    const found: { path: (string | number)[]; message: string }[] = [];
    // A reusable flow starts with its one first step; a workflow with its triggers.
    const component = graph.kind === 'component';
    const starts = component ? roots(graph).slice(0, 1) : triggerBlocks(graph);
    if (component) {
      if (triggerBlocks(graph).length)
        found.push({
          path: [],
          message: 'A reusable flow starts with its first step, not a trigger.',
        });
      if (roots(graph).length !== 1)
        found.push({ path: [], message: 'A reusable flow needs exactly one first step.' });
    } else if (!starts.length)
      found.push({ path: [], message: 'Choose what starts the workflow.' });
    const reached = new Set<string>();
    const walk = (id: string) => {
      if (reached.has(id)) return;
      reached.add(id);
      for (const link of graph.links) if (link.source === id) walk(link.target);
    };
    for (const start of starts) {
      if (graph.links.some((link) => link.target === start.id))
        found.push({
          path: [start.id],
          message: 'Nothing can lead into what starts the workflow.',
        });
      walk(start.id);
    }
    for (const block of graph.blocks) {
      const trigger = triggerOf(block.definition);
      const step = trigger ? undefined : stepOf(block.definition);
      const entry = trigger ?? step;
      if (!entry || !available(entry)) {
        found.push({
          path: [block.id],
          message: `${labelOf(block.definition)} is not offered in this app.`,
        });
        continue;
      }
      if (!reached.has(block.id))
        found.push({ path: [block.id], message: `${entry.label} is not reached from the start.` });
      if (step) {
        const ways = new Set(waysFor(step, block.values).map((way) => way.id));
        for (const link of graph.links)
          if (link.source === block.id && !ways.has(link.sourceHandle ?? 'next'))
            found.push({
              path: [block.id],
              message: `${entry.label} has no way out “${link.sourceHandle}”.`,
            });
      }
      if (!entry.settings) continue;
      const bound = new Set(Object.keys(record(block.values.inputBindings)));
      const { inputBindings: _bindings, ...values } = block.values;
      const parsed = entry.settings.safeParse(values);
      if (parsed.success) continue;
      for (const issue of issuesOf(parsed.error))
        if (!bound.has(String(issue.path[0])))
          found.push({
            path: [block.id, ...issue.path],
            message: `${entry.label}: ${issue.message}`,
          });
    }
    return found;
  };

  /**
   * The graph with each reusable flow it calls pinned (`componentSnapshot`): the latest published
   * version, or the one a use stays on. Refused when a flow is gone, unpublished or calls itself.
   */
  const pin = async (
    ownerId: string,
    graph: WorkflowGraph,
    stack: string[] = [],
  ): Promise<WorkflowGraph> => {
    if (stack.length >= workflowLimits.nesting)
      throw new Refusal(
        `Reusable flows may call reusable flows ${workflowLimits.nesting} levels deep at most.`,
      );
    const blocks: WorkflowBlock[] = [];
    for (const block of graph.blocks) {
      if (block.definition !== builtIn.call && block.definition !== builtIn.forEach) {
        blocks.push(block);
        continue;
      }
      const reference = flowReference.safeParse(block.values.component);
      if (!reference.success) throw new Refusal(`${block.id}: choose a reusable flow.`);
      const chosen = reference.data;
      if (stack.includes(chosen.id))
        throw new Refusal(`${block.id}: a reusable flow may not call itself.`);
      const row = await db().workflow.findFirst({ where: { id: chosen.id, ownerId } });
      const latest = chosen.latest !== false;
      const revision = latest ? (row?.publishedRevision ?? 0) : chosen.revision;
      const version =
        row && revision
          ? await db().workflowVersion.findFirst({
              where: { ownerId, workflowId: row.id, revision },
            })
          : null;
      // Published before versions were kept: the published graph is the latest.
      const child = graphOf(version?.graph ?? (latest ? row?.published : null));
      if (!row || !child)
        throw new Refusal(`${block.id}: the reusable flow it runs is not published.`);
      if (child.kind !== 'component')
        throw new Refusal(`${block.id}: “${row.name}” is no reusable flow.`);
      blocks.push({
        ...block,
        values: {
          ...block.values,
          component: { ...chosen, revision },
          componentSnapshot: (await pin(ownerId, child, [...stack, chosen.id])) as never,
        },
      });
    }
    const pinned = { ...graph, blocks };
    if (JSON.stringify(pinned).length > workflowLimits.pinned)
      throw new Refusal('With its reusable flows, the workflow is larger than 1 MB.');
    return pinned;
  };
  /** The pinned graph, or a person's refusal as an operation's error. */
  const pinned = async (ownerId: string, graph: WorkflowGraph) => {
    try {
      return await pin(ownerId, graph);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      throw new OperationError('BAD_REQUEST', error.message, {
        reason: 'WORKFLOW_NOT_READY',
        issues: [{ path: [], message: error.message }],
      });
    }
  };

  /**
   * Writes a run and its job together; `created: false` when this start key already started the
   * workflow. With `refused` the run is written as failed and never runs: a start by an event or a
   * schedule that its own check refuses stays in the history.
   */
  const begin = async (start: {
    row: WorkflowRow;
    graph: WorkflowGraph;
    block: string;
    input: Record<string, unknown>;
    key: string;
    revision: number;
    mode: 'live' | 'test';
    startedById: string | null;
    actorId: string | null;
    replayOfId?: string;
    refused?: string;
  }): Promise<{ id: string; created: boolean }> => {
    const { row, input, key } = start;
    const tooLarge = JSON.stringify(input).length > workflowLimits.input;
    const error = tooLarge
      ? 'The data that started this run is larger than 100,000 characters, so it did not run.'
      : (start.refused ?? null);
    const id = randomUUID();
    try {
      await (data().trusted as unknown as Transactional).$transaction(async (tx) => {
        await tables(tx).workflowRun.create({
          data: {
            id,
            ownerId: row.ownerId,
            workflowId: row.id,
            revision: start.revision,
            graph: start.graph,
            trigger: start.block,
            // Kept as it came, so a replay runs from it – unless it is too large to keep.
            input: tooLarge ? {} : input,
            key,
            mode: start.mode,
            status: error ? 'failed' : 'queued',
            error,
            startedById: start.startedById,
            actorId: start.actorId,
            replayOfId: start.replayOfId ?? null,
            finishedAt: error ? new Date() : null,
          },
        });
        if (!error)
          await queue().add(tx as never, runJob as never, { runId: id } as never, {
            owner: row.ownerId,
          });
      });
    } catch (failure) {
      const existing = await db().workflowRun.findFirst({
        where: { ownerId: row.ownerId, workflowId: row.id, key },
      });
      if (existing) return { id: existing.id, created: false };
      throw failure;
    }
    await db().workflow.updateMany({
      where: { id: row.id, ownerId: row.ownerId },
      data: { lastRunStatus: error ? 'failed' : 'queued', lastRunAt: new Date() },
    });
    if (error) announce(row, id, 'failed', error, start.mode, start.actorId);
    return { id, created: true };
  };
  /** Tells the app a run of its own ended (`workflows.finished`). */
  const announce = (
    row: Pick<WorkflowRow, 'id' | 'ownerId' | 'name'>,
    runId: string,
    status: WorkflowFinished['status'],
    error: string | null,
    mode: string,
    actorId: string | null,
  ) => {
    const finishedEvent: WorkflowFinished = {
      ownerId: row.ownerId,
      workflowId: row.id,
      name: row.name,
      runId,
      status,
      error: error?.slice(0, 200) ?? null,
      mode: mode === 'test' ? 'test' : 'live',
      actorId,
    };
    // Listeners decide who hears it; a failing one never changes the run.
    try {
      void Promise.resolve(emit('workflows.finished', finishedEvent)).catch(() => {});
    } catch {
      /* the app has no listener for it */
    }
  };
  /**
   * Ends a run that has not ended, and what is still open inside it: its reusable flows' runs and,
   * of a failed one, its step. A run of its own also updates its workflow and is announced.
   */
  const finish = async (run: RunRow, status: Ending['status'], error: string | null) => {
    const open = { in: ['queued', 'running'] };
    const ended = { status, error, finishedAt: new Date() };
    const done = await db().workflowRun.updateMany({
      where: { id: run.id, status: open },
      data: ended,
    });
    if (status !== 'succeeded') {
      const inside = await db().workflowRun.findMany({
        where: { ownerId: run.ownerId, parentId: run.id, status: open },
      });
      for (const flow of inside) await finish(flow, status, error);
    }
    if (status === 'failed')
      await db().workflowStep.updateMany({
        where: { ownerId: run.ownerId, runId: run.id, status: 'running' },
        data: ended,
      });
    if (!done.count || run.parentId) return;
    await db().workflow.updateMany({
      where: { id: run.workflowId, ownerId: run.ownerId },
      data: { lastRunStatus: status },
    });
    const row = await db().workflow.findFirst({
      where: { id: run.workflowId, ownerId: run.ownerId },
    });
    if (row) announce(row, run.id, status, error, run.mode, run.actorId);
  };
  /** For a start nobody waits for: the pinned graph, or the reason it cannot run (kept as a failed run). */
  const pinnedOrReason = async (ownerId: string, graph: WorkflowGraph) => {
    try {
      return { graph: await pin(ownerId, graph), refused: undefined };
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return { graph, refused: error.message };
    }
  };
  /** How a workflow published to run as a test runs: steps show what they would do. */
  const modeOf = (graph: WorkflowGraph): 'live' | 'test' =>
    graph.executionMode === 'test' ? 'test' : 'live';

  /** The next slot's job of each schedule in the published graph; a job that is there stays. */
  const arm = async (row: WorkflowRow) => {
    const graph = graphOf(row.published);
    if (!graph || !row.enabled) return;
    for (const block of graph.blocks) {
      if (block.definition !== builtIn.schedule) continue;
      const settings = scheduleSettings.safeParse(block.values);
      const slot = settings.success ? nextSlot(settings.data, new Date()) : null;
      if (!slot) continue;
      const at = slot.toISOString();
      await queue().addOnce(
        data().trusted as never,
        scheduleJob as never,
        `${row.id}:${row.publishedRevision}:${block.id}:${at}`,
        { workflowId: row.id, revision: row.publishedRevision, block: block.id, slot: at } as never,
        { owner: row.ownerId, runAt: slot },
      );
    }
  };

  /** One app event: the matching workflows of its owner start, each once per event. */
  /** Starts the workflows that begin with this trigger and match the event; returns how many. */
  /** The app pauses this owner's own starts (events, schedules). */
  const paused = async (ownerId: string) =>
    !!(await findService(services, workflowOwners)?.paused(ownerId));
  const started = async (entry: TriggerEntry, value: unknown): Promise<number> => {
    const start = entry.start?.(value);
    if (!start) return 0;
    const rows = await db().workflow.findMany({ where: { ownerId: start.owner, enabled: true } });
    const matched: { row: WorkflowRow; graph: WorkflowGraph; blocks: WorkflowBlock[] }[] = [];
    for (const row of rows) {
      const graph = graphOf(row.published);
      if (!graph) continue;
      const blocks = graph.blocks.filter((block) => {
        if (block.definition !== entry.id) return false;
        const { inputBindings: _bindings, ...settings } = block.values;
        return !entry.matches || entry.matches(settings, start.data);
      });
      if (blocks.length) matched.push({ row, graph, blocks });
    }
    if (!matched.length || (await paused(start.owner))) return 0;
    // What the runs start from is read once, and only now that a workflow starts from it.
    const input = entry.load
      ? await entry.load(start.data, { owner: start.owner, services })
      : start.data;
    if (!input) return 0;
    let added = 0;
    for (const { row, graph, blocks } of matched) {
      const ready = await pinnedOrReason(row.ownerId, graph);
      for (const block of blocks) {
        const run = await begin({
          row,
          graph: ready.graph,
          block: block.id,
          input,
          key: `event:${block.id}:${start.key}`,
          revision: row.publishedRevision,
          mode: modeOf(graph),
          startedById: null,
          actorId: row.publishedById || null,
          refused: ready.refused,
        });
        if (run.created) added++;
      }
    }
    if (added) void queue().kick();
    return added;
  };
  listen('integrations.received', (event) => {
    const item = (event.data as IntegrationReceived | undefined)?.integration;
    const entry = item
      ? integrationTriggers().find((found) => found.id === `integrations.${item}`)
      : undefined;
    if (entry) return started(entry, event.data).then(() => undefined);
  });

  /** Runs one block of a run and records it. `rootId`: the run of its own this run belongs to. */
  const runStep = async (
    run: RunRow,
    block: WorkflowBlock,
    outputs: Record<string, unknown>,
    previous: StepRow | undefined,
    signal: AbortSignal,
    rootId: string,
    own: Record<string, unknown>,
  ): Promise<{ ok: true; output: unknown; way: string | null } | { ok: false; error: string }> => {
    const entry = stepOf(block.definition);
    const startedAt = new Date();
    const failed = (error: string) => ({
      ok: false as const,
      error: `${entry?.label ?? labelOf(block.definition)}: ${error}`,
    });
    // It began before and must not happen twice: the run ends here, with what is known of it.
    if (previous && entry?.once && run.mode !== 'test')
      return failed(
        previous.error ??
          'The server stopped in the middle of it, so it may be done already. Check that before you start the workflow again.',
      );
    const attempts = (previous?.attempts ?? 0) + 1;
    if (previous)
      await db().workflowStep.updateMany({
        where: { id: previous.id },
        data: {
          status: 'running',
          attempts,
          error: null,
          startedAt,
          finishedAt: null,
        },
      });
    const stepId = previous?.id ?? randomUUID();
    if (!previous)
      await db().workflowStep.create({
        data: {
          id: stepId,
          ownerId: run.ownerId,
          runId: run.id,
          block: block.id,
          definition: block.definition,
          status: 'running',
          startedAt,
        },
      });
    /** Records how this try ended, if it is still the one that counts; else this run stops here. */
    const end = async (data: Record<string, unknown>) => {
      const ended = await db().workflowStep.updateMany({
        where: { id: stepId, status: 'running', attempts },
        data: { ...data, finishedAt: new Date() },
      });
      if (!ended.count)
        throw new Error(
          'This step is over (its caller’s time was), or another worker goes on with it.',
        );
    };
    const fail = async (error: string) => {
      await end({ status: 'failed', error });
      return failed(error);
    };
    if (!entry || !available(entry)) return fail('This step is no longer offered in this app.');
    const sources = {
      ...record(run.input),
      ...own,
      steps: outputs,
      run: { id: run.id, startedAt: (run.startedAt ?? startedAt).toISOString() },
      workflow: { id: run.workflowId, revision: run.revision },
    };
    let settings: Record<string, unknown>;
    try {
      settings = settingsOf(block.values, sources);
    } catch (error) {
      return fail(message(error));
    }
    // A reusable flow's pinned graph is the run's, not the step's: it is not shown again per step.
    const { componentSnapshot: _snapshot, ...shown } = settings;
    await db().workflowStep.updateMany({ where: { id: stepId }, data: { input: kept(shown) } });
    let checked: unknown = settings;
    if (entry.settings) {
      const parsed = entry.settings.safeParse(settings);
      if (!parsed.success)
        return fail(
          `It needs other values: ${issuesOf(parsed.error)
            .map((issue) => `${issue.path.join('.') || 'value'} – ${issue.message}`)
            .join('; ')}`,
        );
      checked = parsed.data;
    }
    const limit = AbortSignal.any([signal, AbortSignal.timeout(workflowLimits.stepTime)]);
    let result: WorkflowStepResult;
    try {
      result = await timed(
        block.definition === builtIn.call || block.definition === builtIn.forEach
          ? runFlows(run, block, checked as CallSettings, sources, limit, rootId)
          : Promise.resolve(
              entry.run({
                settings: checked,
                data: record(run.input),
                steps: outputs,
                run: {
                  id: run.id,
                  workflowId: run.workflowId,
                  revision: run.revision,
                  startedAt: (run.startedAt ?? startedAt).toISOString(),
                },
                sources,
                ownerId: run.ownerId,
                key: `${run.id}:${block.id}`,
                test: run.mode === 'test',
                actorId: run.actorId,
                signal: limit,
                services,
              }),
            ),
        workflowLimits.stepTime,
      );
    } catch (error) {
      // The server stops: the job runs again and this step with it.
      if (signal.aborted) throw error;
      const ending = await fail(message(error));
      // So it does when its reusable flow could not go on, unless the step's own time is over.
      if (error instanceof Interrupted && !limit.aborted) throw error;
      return ending;
    }
    const output = kept(result?.output ?? {});
    if (Buffer.byteLength(JSON.stringify(output)) > workflowLimits.output)
      return fail('Its result is larger than 2 MB.');
    const ways = waysFor(entry, block.values);
    const way = ways.length ? (result?.way ?? ways[0]!.id) : null;
    if (way && !ways.some((item) => item.id === way))
      return fail(`It chose the way “${way}”, which it does not have.`);
    await end({ status: 'succeeded', output, way });
    return { ok: true, output, way };
  };

  /** One run of a reusable flow inside a step of `caller`, once per key; a finished one is read back. */
  const runFlow = async (
    caller: RunRow,
    block: WorkflowBlock,
    settings: CallSettings,
    sources: Record<string, unknown>,
    signal: AbortSignal,
    rootId: string,
    loop?: { item: unknown; index: number },
  ): Promise<{ runId: string; ending: Ending }> => {
    const flow = graphOf(block.values.componentSnapshot);
    const first = flow ? roots(flow)[0] : undefined;
    if (!flow || flow.kind !== 'component' || !first)
      throw new Error('The reusable flow was not pinned when the run started.');
    const given = loop ? { ...sources, loop } : sources;
    const values = Object.fromEntries(
      Object.entries(settings.bindings).map(([name, binding]) => [
        name,
        resolveBinding(binding, given),
      ]),
    );
    for (const name of flow.inputs ?? [])
      if (values[name] === undefined || values[name] === null)
        throw new Error(`The reusable flow needs a value for ${name}.`);
    const key = `call:${caller.id}:${block.id}${loop ? `:${loop.index}` : ''}`;
    const where = { ownerId: caller.ownerId, workflowId: settings.component.id, key };
    // A step's own error is an ending; what is thrown from here on is the app's, and its run goes
    // on with the caller's next try.
    try {
      let child = await db().workflowRun.findFirst({ where });
      if (!child)
        child = await db().workflowRun.create({
          data: {
            id: randomUUID(),
            ownerId: caller.ownerId,
            workflowId: settings.component.id,
            revision: settings.component.revision,
            graph: flow,
            trigger: first.id,
            // The caller's data, the values for the flow's inputs, and where it was called from.
            input: {
              ...record(caller.input),
              input: values,
              call: { runId: caller.id, block: block.id, ...(loop ? { index: loop.index } : {}) },
              ...(loop ? { loop } : {}),
            },
            key,
            mode: caller.mode,
            status: 'running',
            startedById: caller.startedById,
            actorId: caller.actorId,
            parentId: caller.id,
            startedAt: new Date(),
          },
        });
      if (child.status === 'failed' || child.status === 'cancelled')
        return {
          runId: child.id,
          ending: { status: child.status, error: child.error, result: null },
        };
      const ending = await walk(child, flow, signal, rootId);
      await finish(child, ending.status, ending.error);
      return { runId: child.id, ending };
    } catch (error) {
      throw new Interrupted(message(error), { cause: error });
    }
  };
  /** A call step runs its flow once; a for-each runs it per item, one after the other, and stops at a failed one. */
  const runFlows = async (
    caller: RunRow,
    block: WorkflowBlock,
    settings: CallSettings,
    sources: Record<string, unknown>,
    signal: AbortSignal,
    rootId: string,
  ): Promise<WorkflowStepResult> => {
    const failed = (ending: Ending, which = 'The reusable flow') =>
      new Error(
        ending.status === 'cancelled'
          ? 'The run was cancelled.'
          : `${which} failed: ${(ending.error ?? 'see its run').replace(/\.$/, '')}.`,
      );
    if (block.definition === builtIn.call) {
      const { runId, ending } = await runFlow(caller, block, settings, sources, signal, rootId);
      if (ending.status !== 'succeeded') throw failed(ending);
      return { output: { result: ending.result as never, runId } };
    }
    const each = settings as ForEachSettings;
    const listed = Array.isArray(each.items)
      ? each.items
      : resolveBinding(valueBinding.parse(each.items), sources);
    if (!Array.isArray(listed)) throw new Error('Its items are no list.');
    if (listed.length > each.maxItems)
      throw new Error(`It has ${listed.length} items; it runs for ${each.maxItems} at most.`);
    const iterations: { index: number; runId: string; status: string; result: unknown }[] = [];
    const results: unknown[] = [];
    for (const [index, item] of listed.entries()) {
      const { runId, ending } = await runFlow(caller, block, each, sources, signal, rootId, {
        item,
        index,
      });
      iterations.push({ index, runId, status: ending.status, result: ending.result });
      if (ending.status !== 'succeeded') throw failed(ending, `Item ${index + 1}`);
      results.push(ending.result);
    }
    return {
      output: {
        iterations,
        results,
        count: listed.length,
        completedCount: results.length,
      } as never,
    };
  };

  /**
   * Walks a run's graph from where it started (a trigger, or a reusable flow's first step) along
   * the ways the steps leave by. A recorded finished step is not run again: after a crash the walk
   * goes on where it stopped. Stops when the run, or the run of its own it belongs to, has ended
   * meanwhile (cancelled, or its caller's time was over).
   */
  const walk = async (
    run: RunRow,
    graph: WorkflowGraph,
    signal: AbortSignal,
    rootId: string,
  ): Promise<Ending> => {
    const startedAt = run.startedAt ?? new Date();
    const running = { ...run, startedAt };
    // The app's own values its references may read, once per walk.
    const own =
      (await findService(services, workflowSources)?.read({
        ownerId: run.ownerId,
        workflowId: run.workflowId,
        runId: run.id,
        actorId: run.actorId,
        test: run.mode === 'test',
        data: record(run.input),
      })) ?? {};
    const recorded = new Map(
      (await db().workflowStep.findMany({ where: { ownerId: run.ownerId, runId: run.id } })).map(
        (step) => [step.block, step],
      ),
    );
    const outputs: Record<string, unknown> = {};
    let result: unknown = null;
    let current = graph.blocks.find((block) => block.id === run.trigger);
    if (!current)
      return { status: 'failed', error: 'The block that started this run is missing.', result };
    for (let count = 0; current; count++) {
      if (count >= workflowLimits.stepsPerRun)
        return {
          status: 'failed',
          error: `The run took more than ${workflowLimits.stepsPerRun} steps.`,
          result,
        };
      const now = await db().workflowRun.findMany({
        where: { ownerId: run.ownerId, id: { in: [...new Set([run.id, rootId])] } },
      });
      if (now.length === 0 || now.some((item) => ['failed', 'cancelled'].includes(item.status)))
        return { status: 'cancelled', error: null, result };
      signal.throwIfAborted();
      const previous = recorded.get(current.id);
      let way: string | null;
      if (previous?.status === 'succeeded') {
        outputs[current.id] = previous.output;
        way = previous.way;
      } else if (current.id === run.trigger && triggerOf(current.definition)) {
        // The trigger's result is the data that started the run.
        outputs[current.id] = run.input;
        way = 'next';
        if (!previous)
          await db().workflowStep.create({
            data: {
              id: randomUUID(),
              ownerId: run.ownerId,
              runId: run.id,
              block: current.id,
              definition: current.definition,
              status: 'succeeded',
              way,
              startedAt,
              finishedAt: new Date(),
            },
          });
      } else {
        const step = await runStep(running, current, outputs, previous, signal, rootId, own);
        if (!step.ok) return { status: 'failed', error: step.error, result };
        outputs[current.id] = step.output;
        way = step.way;
      }
      result = outputs[current.id];
      if (!way) break;
      const from: string = current.id;
      const link = graph.links.find(
        (item) => item.source === from && (item.sourceHandle ?? 'next') === way,
      );
      current = link ? graph.blocks.find((block) => block.id === link.target) : undefined;
    }
    return { status: 'succeeded', error: null, result };
  };

  /** The draft that is ready to publish or try, or the problems a person must solve first. */
  const ready = (row: WorkflowRow) => {
    const graph = graphOf(row.draft);
    const found = graph ? problems(graph) : [{ path: [], message: 'The steps cannot be read.' }];
    if (!graph || found.length)
      throw new OperationError('BAD_REQUEST', 'The workflow is not ready yet.', {
        reason: 'WORKFLOW_NOT_READY',
        issues: found,
      });
    return graph;
  };
  /** The workflows whose draft or published version runs reusable flow `id`. */
  const uses = async (ownerId: string, id: string) => {
    const rows = await db().workflow.findMany({ where: { ownerId }, take: 500 });
    const found: { workflowId: string; name: string; block: string; published: boolean }[] = [];
    for (const row of rows)
      for (const [graph, published] of [
        [graphOf(row.draft), false],
        [graphOf(row.published), true],
      ] as const)
        for (const block of graph?.blocks ?? [])
          if (
            (block.definition === builtIn.call || block.definition === builtIn.forEach) &&
            flowReference.safeParse(block.values.component).data?.id === id
          )
            found.push({ workflowId: row.id, name: row.name, block: block.id, published });
    return found;
  };
  /** A run with each step it recorded, in order. */
  const details = async (ownerId: string, id: string): Promise<WorkflowRunDetails> => {
    const row = await db().workflowRun.findFirst({ where: { id, ownerId } });
    if (!row) throw new OperationError('NOT_FOUND', 'There is no such run.');
    const stepRows = await db().workflowStep.findMany({
      where: { ownerId, runId: id },
      orderBy: { startedAt: 'asc' },
    });
    return {
      ...runView(row),
      input: row.input,
      steps: stepRows.map(stepView),
      graph: graphOf(row.graph),
    };
  };

  return {
    /** Offers a step file; the release takes it back. */
    addStep(id: string, definition: WorkflowStepDefinition, _plugin = ''): () => void {
      if (!nameRule.test(id)) throw new Error(`The workflow step "${id}" has no usable name.`);
      if (fileSteps.has(id) || fileTriggers.has(id) || Object.values(builtIn).includes(id as never))
        throw new Error(`The workflow step "${id}" comes twice.`);
      const given = definition.ways ?? { next: 'Next' };
      fileSteps.set(id, {
        id,
        label: definition.label,
        description: definition.description ?? null,
        fields: describeFields(definition.settings),
        settings: definition.settings as unknown as ZodLike | undefined,
        ways: typeof given === 'function' ? [] : asWays(given),
        ...(typeof given === 'function'
          ? { waysOf: (values: Record<string, unknown>) => asWays(given(values)) }
          : {}),
        requires: definition.requires ?? [],
        once: definition.once,
        run: definition.run,
      });
      return () => void fileSteps.delete(id);
    },
    /** Offers a trigger file and listens to its event; the release stops both. */
    addTrigger(id: string, definition: WorkflowTriggerDefinition, _plugin = ''): () => void {
      if (!nameRule.test(id)) throw new Error(`The workflow trigger "${id}" has no usable name.`);
      if (fileSteps.has(id) || fileTriggers.has(id) || Object.values(builtIn).includes(id as never))
        throw new Error(`The workflow trigger "${id}" comes twice.`);
      const entry: TriggerEntry = {
        id,
        label: definition.label,
        description: definition.description ?? null,
        fields: describeFields(definition.settings),
        settings: definition.settings as unknown as ZodLike | undefined,
        kind: 'event',
        event: definition.event,
        start: definition.start,
        matches: definition.matches,
        load: definition.load,
        requires: definition.requires ?? [],
      };
      fileTriggers.set(id, entry);
      const stop = listen(definition.event, (event) =>
        available(entry) ? started(entry, event.data).then(() => undefined) : undefined,
      );
      return () => {
        stop();
        fileTriggers.delete(id);
      };
    },

    /**
     * An app event, given to the triggers that listen for it as the bus would, but awaited: for an
     * app that wants to know the runs are written (or that opens the owner's place around it).
     * Returns how many runs it started.
     */
    async dispatch(event: string, data: unknown): Promise<number> {
      let count = 0;
      for (const entry of [...fileTriggers.values()])
        if (entry.event === event && available(entry)) count += await started(entry, data);
      return count;
    },

    catalog(): WorkflowCatalog {
      return {
        triggers: triggers().filter(available).map(catalogEntry),
        steps: steps().filter(available).map(catalogEntry),
      };
    },
    async list(ctx: RequestContext): Promise<WorkflowSummary[]> {
      const rows = await requestTables(ctx).workflow.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      return rows.map(summary);
    },
    async get(ctx: RequestContext, id: string): Promise<WorkflowView> {
      return view(await ownWorkflow(ctx, id));
    },
    /**
     * A new draft: it starts with `trigger` (its defaults filled in), or with the steps of `graph`
     * (a copy, a suggestion, a reusable flow), or empty.
     */
    async create(
      ctx: RequestContext,
      input: {
        name: string;
        description?: string;
        trigger?: string;
        graph?: unknown;
        icon?: string;
        color?: string;
        /** An id the app chooses (a UUID), e.g. so a repeated install from a template finds what it made. */
        id?: string;
      },
    ): Promise<WorkflowView> {
      if (input.id !== undefined && !z.uuid().safeParse(input.id).success)
        throw new OperationError('BAD_REQUEST', 'A workflow id is a UUID.');
      let graph: WorkflowGraph = { blocks: [], links: [], groups: [] };
      if (input.graph !== undefined) {
        const parsed = workflowGraph.safeParse(input.graph);
        if (!parsed.success)
          throw new OperationError('BAD_REQUEST', 'The steps cannot be saved like this.', {
            reason: 'WORKFLOW_GRAPH',
            issues: issuesOf(parsed.error),
          });
        graph = parsed.data;
      } else if (input.trigger !== undefined) {
        const trigger = triggerOf(input.trigger);
        if (!trigger || !available(trigger))
          throw new OperationError('BAD_REQUEST', 'This app offers no such start for a workflow.');
        const values = Object.fromEntries(
          trigger.fields
            .filter((field) => field.default !== undefined)
            .map((field) => [field.key, field.default]),
        );
        graph.blocks.push({
          id: 'start',
          definition: trigger.id,
          values: values as never,
          position: { x: 0, y: 0 },
        });
      }
      const person = personOf(ctx);
      // No owner given: the request's rule gives the row its owner.
      const row = await requestTables(ctx).workflow.create({
        data: {
          id: input.id ?? randomUUID(),
          name: input.name,
          description: input.description ?? '',
          icon: input.icon ?? '',
          color: input.color ?? '',
          draft: graph,
          createdById: person,
          updatedById: person,
        },
      });
      return view(row);
    },
    /** Saves the draft: its name and description at once, its steps as a new revision. */
    async save(
      ctx: RequestContext,
      input: {
        id: string;
        expectedVersion: number;
        name?: string;
        description?: string;
        icon?: string;
        color?: string;
        graph?: unknown;
      },
    ): Promise<WorkflowView> {
      const row = await ownWorkflow(ctx, input.id);
      let graph: WorkflowGraph | undefined;
      if (input.graph !== undefined) {
        const parsed = workflowGraph.safeParse(input.graph);
        if (!parsed.success)
          throw new OperationError('BAD_REQUEST', 'The steps cannot be saved like this.', {
            reason: 'WORKFLOW_GRAPH',
            issues: issuesOf(parsed.error),
          });
        graph = parsed.data;
      }
      return view(
        await change(row, input.expectedVersion, {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          ...(graph ? { draft: graph, revision: row.revision + 1 } : {}),
          updatedById: personOf(ctx),
        }),
      );
    },
    /** Makes the draft the version that runs, and switches the workflow on. */
    async publish(
      ctx: RequestContext,
      input: { id: string; expectedVersion: number },
    ): Promise<WorkflowView> {
      const row = await ownWorkflow(ctx, input.id);
      const graph = ready(row);
      // Its reusable flows must be there now; each run pins them again when it starts.
      await pinned(row.ownerId, graph);
      const person = personOf(ctx);
      const published = await change(row, input.expectedVersion, {
        published: graph,
        publishedRevision: row.revision,
        publishedAt: new Date(),
        publishedById: person,
        enabled: true,
        updatedById: person,
      });
      const kept = await db().workflowVersion.findFirst({
        where: { ownerId: row.ownerId, workflowId: row.id, revision: row.revision },
      });
      if (!kept)
        await db().workflowVersion.create({
          data: {
            id: randomUUID(),
            ownerId: row.ownerId,
            workflowId: row.id,
            revision: row.revision,
            graph,
            publishedById: person,
          },
        });
      await arm(published);
      return view(published);
    },
    /** Switches the published version on or off; off, nothing starts it. */
    async setEnabled(
      ctx: RequestContext,
      input: { id: string; enabled: boolean; expectedVersion: number },
    ): Promise<WorkflowView> {
      const row = await ownWorkflow(ctx, input.id);
      if (!row.publishedRevision)
        throw new OperationError('CONFLICT', 'Publish the workflow first.', {
          reason: 'WORKFLOW_NOT_PUBLISHED',
        });
      const changed = await change(row, input.expectedVersion, {
        enabled: input.enabled,
        updatedById: personOf(ctx),
      });
      if (changed.enabled) await arm(changed);
      return view(changed);
    },
    /** Deletes the workflow with its runs, open ones stop; its schedules end at their next slot. */
    async remove(
      ctx: RequestContext,
      input: { id: string; expectedVersion: number },
    ): Promise<void> {
      const row = await ownWorkflow(ctx, input.id);
      if (row.version !== input.expectedVersion) throw changedMeanwhile();
      const using = (await uses(row.ownerId, row.id)).filter((use) => use.published);
      if (using.length)
        throw new OperationError(
          'CONFLICT',
          `“${using[0]!.name}” runs this reusable flow. Change it first.`,
          { reason: 'WORKFLOW_IN_USE' },
        );
      const open = await db().workflowRun.findMany({
        where: { ownerId: row.ownerId, workflowId: row.id, status: { in: ['queued', 'running'] } },
      });
      for (const run of open) await finish(run, 'cancelled', null);
      await (data().trusted as unknown as Transactional).$transaction(async (tx) => {
        const runs = await tables(tx).workflowRun.findMany({
          where: { ownerId: row.ownerId, workflowId: row.id },
          select: { id: true },
        });
        const ids = runs.map((run) => run.id);
        if (ids.length) {
          await tables(tx).workflowStep.deleteMany({
            where: { ownerId: row.ownerId, runId: { in: ids } },
          });
          await tables(tx).workflowRun.deleteMany({
            where: { ownerId: row.ownerId, id: { in: ids } },
          });
        }
        const done = await tables(tx).workflow.deleteMany({
          where: { id: row.id, ownerId: row.ownerId, version: input.expectedVersion },
        });
        if (done.count !== 1) throw changedMeanwhile();
      });
    },
    /** "Run now": the published version, when it starts by hand and is on; `data` goes along. */
    async start(
      ctx: RequestContext,
      input: { id: string; data?: Record<string, unknown> },
    ): Promise<WorkflowRunView> {
      const row = await ownWorkflow(ctx, input.id);
      const graph = graphOf(row.published);
      const block = graph?.blocks.find((item) => item.definition === builtIn.manual);
      if (!graph || !block)
        throw new OperationError('CONFLICT', 'The published workflow does not start by hand.', {
          reason: 'WORKFLOW_NOT_MANUAL',
        });
      if (!row.enabled)
        throw new OperationError('CONFLICT', 'The workflow is off. Turn it on first.', {
          reason: 'WORKFLOW_OFF',
        });
      const person = ctx.user as { id?: string; name?: string } | null;
      const run = await begin({
        row,
        graph: await pinned(row.ownerId, graph),
        block: block.id,
        input: {
          ...input.data,
          startedBy: { id: person?.id ?? null, name: person?.name ?? null },
        },
        key: `manual:${randomUUID()}`,
        revision: row.publishedRevision,
        mode: modeOf(graph),
        startedById: personOf(ctx) || null,
        actorId: personOf(ctx) || null,
      });
      void queue().kick();
      const found = await db().workflowRun.findFirst({
        where: { id: run.id, ownerId: row.ownerId },
      });
      return runView(found!);
    },
    /**
     * Tries the draft as a test: steps with an effect outside show what they would do. `data` is
     * what the trigger would give (for a reusable flow: the values of its inputs); `trigger` picks
     * one of several. Published or not, the draft must be ready.
     */
    async try(
      ctx: RequestContext,
      input: { id: string; data?: Record<string, unknown>; trigger?: string },
    ): Promise<WorkflowRunView> {
      const row = await ownWorkflow(ctx, input.id);
      const graph = ready(row);
      const component = graph.kind === 'component';
      const block = component
        ? roots(graph)[0]
        : graph.blocks.find((item) =>
            input.trigger ? item.id === input.trigger : !!triggerOf(item.definition),
          );
      if (!block || (!component && !triggerOf(block.definition)))
        throw new OperationError('BAD_REQUEST', 'There is no such trigger in this workflow.');
      const person = ctx.user as { id?: string; name?: string } | null;
      const given =
        input.data ??
        (block.definition === builtIn.manual
          ? { startedBy: { id: person?.id ?? null, name: person?.name ?? null } }
          : {});
      const run = await begin({
        row,
        graph: await pinned(row.ownerId, graph),
        block: block.id,
        input: component ? { input: given } : given,
        key: `try:${randomUUID()}`,
        revision: row.revision,
        mode: 'test',
        startedById: personOf(ctx) || null,
        actorId: personOf(ctx) || null,
      });
      void queue().kick();
      return runView(
        (await db().workflowRun.findFirst({ where: { id: run.id, ownerId: row.ownerId } }))!,
      );
    },
    /** Runs a finished run again as a test: the same pinned steps, the same data. */
    async replay(ctx: RequestContext, input: { runId: string }): Promise<WorkflowRunView> {
      const previous = await ownRun(ctx, input.runId);
      const ownerId = previous.ownerId;
      if (previous.parentId)
        throw new OperationError('BAD_REQUEST', 'Replay the run that called this reusable flow.');
      if (!finished.has(previous.status))
        throw new OperationError('CONFLICT', 'The run has not ended yet.', {
          reason: 'WORKFLOW_RUN_GOING',
        });
      const row = await find(ownerId, previous.workflowId);
      const graph = graphOf(previous.graph);
      if (!graph) throw new OperationError('BAD_REQUEST', 'The run can no longer be read.');
      const run = await begin({
        row,
        graph,
        block: previous.trigger,
        input: record(previous.input),
        key: `replay:${randomUUID()}`,
        revision: previous.revision,
        mode: 'test',
        startedById: personOf(ctx) || null,
        actorId: personOf(ctx) || null,
        replayOfId: previous.id,
      });
      void queue().kick();
      return runView((await db().workflowRun.findFirst({ where: { id: run.id, ownerId } }))!);
    },
    /** A workflow's published versions, newest first. */
    async versions(ctx: RequestContext, input: { id: string }): Promise<WorkflowVersionView[]> {
      const row = await ownWorkflow(ctx, input.id);
      const rows = await db().workflowVersion.findMany({
        where: { ownerId: row.ownerId, workflowId: row.id },
        orderBy: { revision: 'desc' },
        take: 100,
      });
      return rows.map((version) => ({
        revision: version.revision,
        publishedAt: version.publishedAt.toISOString(),
        publishedById: version.publishedById,
      }));
    },
    /** Which workflows run this reusable flow, in their draft or their published version. */
    async uses(ctx: RequestContext, input: { id: string }) {
      const row = await ownWorkflow(ctx, input.id);
      return uses(row.ownerId, row.id);
    },
    /** The latest runs of a workflow, 30 at a time; `before` pages back. */
    async runs(
      ctx: RequestContext,
      input: { workflowId: string; before?: string },
    ): Promise<WorkflowRunView[]> {
      const { ownerId } = await ownWorkflow(ctx, input.workflowId);
      const rows = await db().workflowRun.findMany({
        where: {
          ownerId,
          workflowId: input.workflowId,
          ...(input.before ? { createdAt: { lt: new Date(input.before) } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      return rows.map(runView);
    },
    /**
     * One page of a workflow's runs with their steps and pinned graphs and how many runs match: `filter` keeps runs
     * by their fields, `search` finds a run's id or a word of its error.
     */
    async searchRuns(
      ctx: RequestContext,
      input: z.input<typeof runSearch>,
    ): Promise<{ items: WorkflowRunDetails[]; total: number }> {
      const parsed = runSearch.safeParse(input);
      if (!parsed.success)
        throw new OperationError('BAD_REQUEST', 'This search of runs cannot be read.', {
          reason: 'WORKFLOW_RUN_SEARCH',
          issues: issuesOf(parsed.error),
        });
      const query = parsed.data;
      const { ownerId } = await ownWorkflow(ctx, query.workflowId);
      const where = {
        ownerId,
        workflowId: query.workflowId,
        AND: [
          ...(query.filter ? [query.filter] : []),
          ...(query.search
            ? [{ OR: [{ id: { contains: query.search } }, { error: { contains: query.search } }] }]
            : []),
        ],
      };
      const [rows, total] = await Promise.all([
        db().workflowRun.findMany({
          where,
          orderBy: [runSorts[query.sort], { id: 'desc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        db().workflowRun.count({ where }),
      ]);
      const ids = rows.map((row) => row.id);
      const stepRows = ids.length
        ? await db().workflowStep.findMany({
            where: { ownerId, runId: { in: ids } },
            orderBy: { startedAt: 'asc' },
          })
        : [];
      return {
        total,
        items: rows.map((row) => ({
          ...runView(row),
          input: row.input,
          steps: stepRows.filter((step) => step.runId === row.id).map(stepView),
          graph: graphOf(row.graph), // read with the row anyway: a run shows its steps on the graph it ran
        })),
      };
    },
    /**
     * Deletes old finished runs with their steps: succeeded and cancelled ones after
     * `finishedDays`, failed ones after `failedDays`. For the app's retention task: it reaches every
     * owner the trusted database reaches. Returns how many runs went.
     */
    async sweep(input: {
      finishedDays: number;
      failedDays: number;
      now?: Date;
      signal?: AbortSignal;
    }): Promise<number> {
      const now = (input.now ?? new Date()).getTime();
      const classes = [
        { status: { in: ['succeeded', 'cancelled'] }, days: input.finishedDays },
        { status: { in: ['failed'] }, days: input.failedDays },
      ];
      let removed = 0;
      for (const { status, days } of classes)
        for (;;) {
          input.signal?.throwIfAborted();
          const rows = await db().workflowRun.findMany({
            where: { status, finishedAt: { lt: new Date(now - days * day) } },
            orderBy: { finishedAt: 'asc' },
            select: { id: true },
            take: 100,
          });
          if (!rows.length) break;
          const ids = rows.map((row) => row.id);
          removed += await (data().trusted as unknown as Transactional).$transaction(async (tx) => {
            await tables(tx).workflowStep.deleteMany({ where: { runId: { in: ids } } });
            return (await tables(tx).workflowRun.deleteMany({ where: { id: { in: ids } } })).count;
          });
          if (rows.length < 100) break;
        }
      return removed;
    },
    async run(ctx: RequestContext, id: string): Promise<WorkflowRunDetails> {
      return details((await ownRun(ctx, id)).ownerId, id);
    },
    /** Stops a run that has not finished; a step that is running ends first. */
    async cancel(ctx: RequestContext, id: string): Promise<WorkflowRunDetails> {
      const row = await ownRun(ctx, id);
      const ownerId = row.ownerId;
      await finish(row, 'cancelled', null);
      return details(ownerId, id);
    },

    /** The job of one run: walks the pinned graph and records each step. */
    async execute(
      ownerId: string,
      runId: string,
      signal: AbortSignal,
      last = false,
    ): Promise<void> {
      const run = await db().workflowRun.findFirst({ where: { id: runId, ownerId } });
      // A reusable flow's run goes on inside its caller's step, never by a job of its own.
      if (!run || run.parentId) return;
      // It ended meanwhile: what is still open inside it (the database went away) ends as well.
      if (finished.has(run.status)) return finish(run, run.status as Ending['status'], run.error);
      const graph = graphOf(run.graph);
      if (!graph) return finish(run, 'failed', 'The saved workflow can no longer be read.');
      const startedAt = run.startedAt ?? new Date();
      await db().workflowRun.updateMany({
        where: { id: run.id, status: { in: ['queued', 'running'] } },
        data: { status: 'running', startedAt },
      });
      await db().workflow.updateMany({
        where: { id: run.workflowId, ownerId },
        data: { lastRunStatus: 'running' },
      });
      let ending: Ending;
      try {
        ending = await walk({ ...run, startedAt }, graph, signal, run.id);
      } catch (error) {
        // The last try: the run ends as failed instead of waiting forever.
        if (last) await finish(run, 'failed', 'The run could not be finished.');
        throw error;
      }
      if (ending.status !== 'cancelled') await finish(run, ending.status, ending.error);
    },
    /** The job of one schedule slot: starts its run once, then sets up the next slot. */
    async scheduled(
      ownerId: string,
      input: { workflowId: string; revision: number; block: string; slot: string },
    ): Promise<void> {
      const row = await db().workflow.findFirst({ where: { id: input.workflowId, ownerId } });
      // A new version, switching off or deleting ends this chain; publishing starts a new one.
      if (!row || !row.enabled || row.publishedRevision !== input.revision) return;
      const graph = graphOf(row.published);
      const block = graph?.blocks.find(
        (item) => item.id === input.block && item.definition === builtIn.schedule,
      );
      const settings = block ? scheduleSettings.safeParse(block.values) : undefined;
      if (!graph || !block || !settings?.success) return;
      const run = (await paused(ownerId))
        ? { created: false }
        : await (async () => {
            const ready = await pinnedOrReason(ownerId, graph);
            return begin({
              row,
              graph: ready.graph,
              block: block.id,
              input: { slot: input.slot },
              key: `schedule:${block.id}:${input.slot}`,
              revision: row.publishedRevision,
              mode: modeOf(graph),
              startedById: null,
              actorId: row.publishedById || null,
              refused: ready.refused,
            });
          })();
      const next = nextSlot(settings.data, new Date(Math.max(Date.now(), Date.parse(input.slot))));
      if (next) {
        const at = next.toISOString();
        await queue().addOnce(
          data().trusted as never,
          scheduleJob as never,
          `${row.id}:${row.publishedRevision}:${block.id}:${at}`,
          {
            workflowId: row.id,
            revision: row.publishedRevision,
            block: block.id,
            slot: at,
          } as never,
          { owner: ownerId, runAt: next },
        );
      }
      if (run.created) void queue().kick();
    },
  };
};

export type Workflows = ReturnType<typeof create>;
export default defineService(create as never, { requires: ['data.database', 'jobs.queue'] });
