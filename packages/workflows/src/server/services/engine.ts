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
import { settingsOf, workflowGraph, type WorkflowBlock, type WorkflowGraph } from '../../graph.js';
import {
  builtIn,
  workflowLimits,
  type WorkflowCatalog,
  type WorkflowCatalogEntry,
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
  type WorkflowView,
} from '../../index.js';

// The engine of an organization's workflows. A start (by hand, a schedule's slot, an app event)
// writes the run – pinning the published graph – and its job in one transaction; one start key
// starts a workflow once. The job walks the graph from the trigger along the ways the steps leave
// by and records every step; a finished step never runs again, so a retry after a crash goes on
// where the run stopped. A step's own error ends the run as failed: nothing repeats it by itself.
// Schedules are a chain of jobs, one per slot, keyed by workflow, revision, block and slot.

type WorkflowRow = {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  draft: unknown;
  published: unknown;
  revision: number;
  publishedRevision: number;
  enabled: boolean;
  version: number;
  publishedAt: Date | null;
  lastRunStatus: string | null;
  lastRunAt: Date | null;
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
  startedById: string | null;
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
type Table<Row> = {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  create(args: { data: object }): Promise<Row>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = {
  workflow: Table<WorkflowRow>;
  workflowRun: Table<RunRow>;
  workflowStep: Table<StepRow>;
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
  start?(data: unknown): WorkflowStart | null | undefined;
  matches?(settings: any, data: Record<string, unknown>): boolean;
  requires: readonly string[];
};
type StepEntry = {
  id: string;
  label: string;
  description: string | null;
  fields: DescribedField[];
  settings?: ZodLike;
  ways: Way[];
  requires: readonly string[];
  run(context: WorkflowStepContext<any>): WorkflowStepResult | Promise<WorkflowStepResult>;
};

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

const scheduleSettings = z
  .object({
    cron: z.string().trim().min(1).max(120).meta({
      title: 'When',
      placeholder: '0 9 * * 1-5',
      description:
        'Minute, hour, day of the month, month and weekday: 0 9 * * 1-5 runs at 9:00 on weekdays, */15 * * * * every 15 minutes.',
    }),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .default('UTC')
      .meta({ title: 'Time zone', placeholder: 'Europe/Berlin' }),
  })
  .superRefine((value, context) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value.timezone });
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['timezone'],
        message: 'Choose a known time zone, like Europe/Berlin.',
      });
      return;
    }
    try {
      new Cron(value.cron, { paused: true, timezone: value.timezone, mode: '5-part' }).stop();
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['cron'],
        message: 'This is no schedule; 0 9 * * 1-5 is one.',
      });
    }
  });
/** The next slot of a schedule after `after`; none when it has no more. */
const nextSlot = (settings: { cron: string; timezone: string }, after: Date) => {
  const timer = new Cron(settings.cron, {
    paused: true,
    timezone: settings.timezone,
    mode: '5-part',
  });
  try {
    return timer.nextRun(after);
  } finally {
    timer.stop();
  }
};

const changedMeanwhile = () =>
  new OperationError('CONFLICT', 'Someone changed this workflow meanwhile. Reload and try again.', {
    reason: 'WORKFLOW_CHANGED',
  });
const notFound = () => new OperationError('NOT_FOUND', 'There is no such workflow.');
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
        run: async ({ settings, ownerId, signal }: WorkflowStepContext<any>) => ({
          output: await hub()!.run(ownerId, item.id, action.id, settings, signal),
        }),
      })),
    );
  const triggers = () => [manual, schedule, ...fileTriggers.values(), ...integrationTriggers()];
  const steps = () => [...fileSteps.values(), ...integrationSteps()];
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

  const ownerOf = (ctx: RequestContext) => {
    if (!ctx.organization)
      throw new OperationError(
        'BAD_REQUEST',
        'Workflows belong to an organization: choose one first.',
      );
    return ctx.organization.id;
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
      name: row.name,
      description: row.description,
      enabled: row.enabled,
      revision: row.revision,
      publishedRevision: row.publishedRevision,
      trigger: first ? labelOf(first.definition) : null,
      lastRun:
        row.lastRunStatus && row.lastRunAt
          ? { status: row.lastRunStatus as WorkflowRunStatus, at: row.lastRunAt.toISOString() }
          : null,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  };
  const view = (row: WorkflowRow): WorkflowView => {
    const published = graphOf(row.published);
    return {
      ...summary(row),
      graph: graphOf(row.draft) ?? { blocks: [], links: [], groups: [] },
      publishedAt: iso(row.publishedAt),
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
      startedById: row.startedById,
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
    const starts = triggerBlocks(graph);
    if (!starts.length) found.push({ path: [], message: 'Choose what starts the workflow.' });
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
        const ways = new Set(step.ways.map((way) => way.id));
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

  /** Writes a run and its job together; false when this start key already started the workflow. */
  const begin = async (
    row: WorkflowRow,
    graph: WorkflowGraph,
    block: string,
    input: Record<string, unknown>,
    key: string,
    startedById: string | null,
  ): Promise<{ id: string; created: boolean }> => {
    const tooLarge = JSON.stringify(input).length > workflowLimits.input;
    const id = randomUUID();
    try {
      await (data().trusted as unknown as Transactional).$transaction(async (tx) => {
        await tables(tx).workflowRun.create({
          data: {
            id,
            ownerId: row.ownerId,
            workflowId: row.id,
            revision: row.publishedRevision,
            graph,
            trigger: block,
            input: tooLarge ? {} : input,
            key,
            status: tooLarge ? 'failed' : 'queued',
            error: tooLarge
              ? 'The data that started this run is larger than 100,000 characters, so it did not run.'
              : null,
            startedById,
            finishedAt: tooLarge ? new Date() : null,
          },
        });
        if (!tooLarge)
          await queue().add(tx as never, runJob as never, { runId: id } as never, {
            owner: row.ownerId,
          });
      });
    } catch (error) {
      const existing = await db().workflowRun.findFirst({
        where: { ownerId: row.ownerId, workflowId: row.id, key },
      });
      if (existing) return { id: existing.id, created: false };
      throw error;
    }
    await db().workflow.updateMany({
      where: { id: row.id, ownerId: row.ownerId },
      data: { lastRunStatus: tooLarge ? 'failed' : 'queued', lastRunAt: new Date() },
    });
    return { id, created: true };
  };
  const finish = async (run: RunRow, status: WorkflowRunStatus, error: string | null) => {
    const done = await db().workflowRun.updateMany({
      where: { id: run.id, status: { in: ['queued', 'running'] } },
      data: { status, error, finishedAt: new Date() },
    });
    if (done.count)
      await db().workflow.updateMany({
        where: { id: run.workflowId, ownerId: run.ownerId },
        data: { lastRunStatus: status },
      });
  };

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
  const started = async (entry: TriggerEntry, value: unknown) => {
    const start = entry.start?.(value);
    if (!start) return;
    const rows = await db().workflow.findMany({ where: { ownerId: start.owner, enabled: true } });
    let added = false;
    for (const row of rows) {
      const graph = graphOf(row.published);
      if (!graph) continue;
      for (const block of graph.blocks) {
        if (block.definition !== entry.id) continue;
        const { inputBindings: _bindings, ...settings } = block.values;
        if (entry.matches && !entry.matches(settings, start.data)) continue;
        const run = await begin(
          row,
          graph,
          block.id,
          start.data,
          `event:${block.id}:${start.key}`,
          null,
        );
        added ||= run.created;
      }
    }
    if (added) void queue().kick();
  };
  listen('integrations.received', (event) => {
    const item = (event.data as IntegrationReceived | undefined)?.integration;
    const entry = item
      ? integrationTriggers().find((found) => found.id === `integrations.${item}`)
      : undefined;
    if (entry) return started(entry, event.data);
  });

  /** Runs one block of a run and records it. */
  const runStep = async (
    run: RunRow,
    block: WorkflowBlock,
    outputs: Record<string, unknown>,
    previous: StepRow | undefined,
    signal: AbortSignal,
  ): Promise<{ ok: true; output: unknown; way: string | null } | { ok: false; error: string }> => {
    const entry = stepOf(block.definition);
    const startedAt = new Date();
    if (previous)
      await db().workflowStep.updateMany({
        where: { id: previous.id },
        data: {
          status: 'running',
          attempts: previous.attempts + 1,
          error: null,
          output: null,
          way: null,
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
    const fail = async (error: string) => {
      await db().workflowStep.updateMany({
        where: { id: stepId },
        data: { status: 'failed', error, finishedAt: new Date() },
      });
      return {
        ok: false as const,
        error: `${entry?.label ?? labelOf(block.definition)}: ${error}`,
      };
    };
    if (!entry || !available(entry)) return fail('This step is no longer offered in this app.');
    const sources = {
      ...record(run.input),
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
    await db().workflowStep.updateMany({ where: { id: stepId }, data: { input: kept(settings) } });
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
        Promise.resolve(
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
            ownerId: run.ownerId,
            key: `${run.id}:${block.id}`,
            signal: limit,
            services,
          }),
        ),
        workflowLimits.stepTime,
      );
    } catch (error) {
      // The server stops: the job runs again and this step with it.
      if (signal.aborted) throw error;
      return fail(message(error));
    }
    const output = kept(result?.output ?? {});
    if (Buffer.byteLength(JSON.stringify(output)) > workflowLimits.output)
      return fail('Its result is larger than 256 KB.');
    const way = entry.ways.length ? (result?.way ?? entry.ways[0]!.id) : null;
    if (way && !entry.ways.some((item) => item.id === way))
      return fail(`It chose the way “${way}”, which it does not have.`);
    await db().workflowStep.updateMany({
      where: { id: stepId },
      data: { status: 'succeeded', output, way, finishedAt: new Date() },
    });
    return { ok: true, output, way };
  };

  /** A run with each step it recorded, in order. */
  const details = async (ownerId: string, id: string): Promise<WorkflowRunDetails> => {
    const row = await db().workflowRun.findFirst({ where: { id, ownerId } });
    if (!row) throw new OperationError('NOT_FOUND', 'There is no such run.');
    const stepRows = await db().workflowStep.findMany({
      where: { ownerId, runId: id },
      orderBy: { startedAt: 'asc' },
    });
    return { ...runView(row), input: row.input, steps: stepRows.map(stepView) };
  };

  return {
    /** Offers a step file; the release takes it back. */
    addStep(id: string, definition: WorkflowStepDefinition, _plugin = ''): () => void {
      if (!nameRule.test(id)) throw new Error(`The workflow step "${id}" has no usable name.`);
      if (
        fileSteps.has(id) ||
        fileTriggers.has(id) ||
        id === builtIn.manual ||
        id === builtIn.schedule
      )
        throw new Error(`The workflow step "${id}" comes twice.`);
      const ways = Object.entries(definition.ways ?? { next: 'Next' }).map(([way, label]) => ({
        id: way,
        label,
      }));
      fileSteps.set(id, {
        id,
        label: definition.label,
        description: definition.description ?? null,
        fields: describeFields(definition.settings),
        settings: definition.settings as unknown as ZodLike | undefined,
        ways,
        requires: definition.requires ?? [],
        run: definition.run,
      });
      return () => void fileSteps.delete(id);
    },
    /** Offers a trigger file and listens to its event; the release stops both. */
    addTrigger(id: string, definition: WorkflowTriggerDefinition, _plugin = ''): () => void {
      if (!nameRule.test(id)) throw new Error(`The workflow trigger "${id}" has no usable name.`);
      if (
        fileSteps.has(id) ||
        fileTriggers.has(id) ||
        id === builtIn.manual ||
        id === builtIn.schedule
      )
        throw new Error(`The workflow trigger "${id}" comes twice.`);
      const entry: TriggerEntry = {
        id,
        label: definition.label,
        description: definition.description ?? null,
        fields: describeFields(definition.settings),
        settings: definition.settings as unknown as ZodLike | undefined,
        kind: 'event',
        start: definition.start,
        matches: definition.matches,
        requires: definition.requires ?? [],
      };
      fileTriggers.set(id, entry);
      const stop = listen(definition.event, (event) =>
        available(entry) ? started(entry, event.data) : undefined,
      );
      return () => {
        stop();
        fileTriggers.delete(id);
      };
    },

    catalog(): WorkflowCatalog {
      return {
        triggers: triggers().filter(available).map(catalogEntry),
        steps: steps().filter(available).map(catalogEntry),
      };
    },
    async list(ctx: RequestContext): Promise<WorkflowSummary[]> {
      const rows = await db().workflow.findMany({
        where: { ownerId: ownerOf(ctx) },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      return rows.map(summary);
    },
    async get(ctx: RequestContext, id: string): Promise<WorkflowView> {
      return view(await find(ownerOf(ctx), id));
    },
    async create(
      ctx: RequestContext,
      input: { name: string; description?: string; trigger: string },
    ): Promise<WorkflowView> {
      const ownerId = ownerOf(ctx);
      const trigger = triggerOf(input.trigger);
      if (!trigger || !available(trigger))
        throw new OperationError('BAD_REQUEST', 'This app offers no such start for a workflow.');
      const values = Object.fromEntries(
        trigger.fields
          .filter((field) => field.default !== undefined)
          .map((field) => [field.key, field.default]),
      );
      const graph: WorkflowGraph = {
        blocks: [
          {
            id: 'start',
            definition: trigger.id,
            values: values as never,
            position: { x: 0, y: 0 },
          },
        ],
        links: [],
        groups: [],
      };
      const person = personOf(ctx);
      const row = await db().workflow.create({
        data: {
          id: randomUUID(),
          ownerId,
          name: input.name,
          description: input.description ?? '',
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
        graph?: unknown;
      },
    ): Promise<WorkflowView> {
      const row = await find(ownerOf(ctx), input.id);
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
      const row = await find(ownerOf(ctx), input.id);
      const graph = graphOf(row.draft);
      const found = graph ? problems(graph) : [{ path: [], message: 'The steps cannot be read.' }];
      if (found.length)
        throw new OperationError('BAD_REQUEST', 'The workflow is not ready to publish.', {
          reason: 'WORKFLOW_NOT_READY',
          issues: found,
        });
      const published = await change(row, input.expectedVersion, {
        published: graph,
        publishedRevision: row.revision,
        publishedAt: new Date(),
        enabled: true,
        updatedById: personOf(ctx),
      });
      await arm(published);
      return view(published);
    },
    /** Switches the published version on or off; off, nothing starts it. */
    async setEnabled(
      ctx: RequestContext,
      input: { id: string; enabled: boolean; expectedVersion: number },
    ): Promise<WorkflowView> {
      const row = await find(ownerOf(ctx), input.id);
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
    /** Deletes the workflow with its runs; its schedules end at their next slot. */
    async remove(
      ctx: RequestContext,
      input: { id: string; expectedVersion: number },
    ): Promise<void> {
      const row = await find(ownerOf(ctx), input.id);
      if (row.version !== input.expectedVersion) throw changedMeanwhile();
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
    /** "Run now": the published version, when it starts by hand and is on. */
    async start(ctx: RequestContext, input: { id: string }): Promise<WorkflowRunView> {
      const row = await find(ownerOf(ctx), input.id);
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
      const run = await begin(
        row,
        graph,
        block.id,
        { startedBy: { id: person?.id ?? null, name: person?.name ?? null } },
        `manual:${randomUUID()}`,
        personOf(ctx) || null,
      );
      void queue().kick();
      const found = await db().workflowRun.findFirst({
        where: { id: run.id, ownerId: row.ownerId },
      });
      return runView(found!);
    },
    /** The latest runs of a workflow, 30 at a time; `before` pages back. */
    async runs(
      ctx: RequestContext,
      input: { workflowId: string; before?: string },
    ): Promise<WorkflowRunView[]> {
      const ownerId = ownerOf(ctx);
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
    async run(ctx: RequestContext, id: string): Promise<WorkflowRunDetails> {
      return details(ownerOf(ctx), id);
    },
    /** Stops a run that has not finished; a step that is running ends first. */
    async cancel(ctx: RequestContext, id: string): Promise<WorkflowRunDetails> {
      const ownerId = ownerOf(ctx);
      const row = await db().workflowRun.findFirst({ where: { id, ownerId } });
      if (!row) throw new OperationError('NOT_FOUND', 'There is no such run.');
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
      if (!run || finished.has(run.status)) return;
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
      const running = { ...run, startedAt };
      const recorded = new Map(
        (await db().workflowStep.findMany({ where: { ownerId, runId: run.id } })).map((step) => [
          step.block,
          step,
        ]),
      );
      const outputs: Record<string, unknown> = {};
      let current = graph.blocks.find((block) => block.id === run.trigger);
      if (!current) return finish(run, 'failed', 'The block that started this run is missing.');
      try {
        for (let count = 0; current; count++) {
          if (count >= workflowLimits.stepsPerRun)
            return finish(
              run,
              'failed',
              `The run took more than ${workflowLimits.stepsPerRun} steps.`,
            );
          const now = await db().workflowRun.findFirst({ where: { id: run.id, ownerId } });
          if (!now || finished.has(now.status)) return;
          const previous = recorded.get(current.id);
          let way: string | null;
          if (previous?.status === 'succeeded') {
            outputs[current.id] = previous.output;
            way = previous.way;
          } else if (current.id === run.trigger) {
            // The trigger's result is the data that started the run.
            outputs[current.id] = run.input;
            way = 'next';
            if (!previous)
              await db().workflowStep.create({
                data: {
                  id: randomUUID(),
                  ownerId,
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
            const result = await runStep(running, current, outputs, previous, signal);
            if (!result.ok) return finish(run, 'failed', result.error);
            outputs[current.id] = result.output;
            way = result.way;
          }
          if (!way) break;
          const from: string = current.id;
          const link = graph.links.find(
            (item) => item.source === from && (item.sourceHandle ?? 'next') === way,
          );
          current = link ? graph.blocks.find((block) => block.id === link.target) : undefined;
        }
      } catch (error) {
        // The last try: the run ends as failed instead of waiting forever.
        if (last && !signal.aborted) await finish(run, 'failed', 'The run could not be finished.');
        throw error;
      }
      await finish(run, 'succeeded', null);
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
      const run = await begin(
        row,
        graph,
        block.id,
        { slot: input.slot },
        `schedule:${block.id}:${input.slot}`,
        null,
      );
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
