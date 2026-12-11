import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { describeFields, findService, getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { jobs } from '@bitakit/jobs';
import { secrets } from '@bitakit/secrets';
import {
  integrationLimits,
  type IntegrationDefinition,
  type IntegrationFacts,
  type IntegrationField,
  type IntegrationReceived,
  type IntegrationTools,
  type IntegrationView,
  type IntegrationsOverview,
} from '../../index.js';

// The connections of each organization and the requests their services send. A request's rows are
// its organization's (`@@owner`); the incoming route and the job work as the system and name the
// owner. A received event is recorded once and published by a job in the same step, so an event
// that was answered is never lost, even when the app stops right after answering.

type ConnectionRow = {
  id: string;
  ownerId: string;
  integration: string;
  enabled: boolean;
  settings: unknown;
  secrets: string;
  hook: string;
  version: number;
  lastEventAt: Date | null;
  updatedAt: Date;
};
type EventRow = {
  id: string;
  ownerId: string;
  integration: string;
  externalId: string;
  type: string;
  data: unknown;
  receivedAt: Date;
};
type Table<Row> = {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  create(args: { data: object }): Promise<Row>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = { integrationConnection: Table<ConnectionRow>; integrationEvent: Table<EventRow> };
const tables = (db: unknown) => db as Db;
type Transactional = { $transaction<T>(work: (tx: unknown) => Promise<T>): Promise<T> };

type Known = { plugin: string; definition: IntegrationDefinition };
type Parsed = {
  success: boolean;
  data?: unknown;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
};
type ZodLike = {
  safeParse(value: unknown): Parsed;
  meta?: () => Record<string, unknown> | undefined;
  unwrap?: () => ZodLike;
  shape?: Record<string, ZodLike>;
};

const publishJob = 'integrations.publish';
const sealContext = (ownerId: string, id: string) => `integrations:${ownerId}:${id}`;
/** The fields of a connection, from the integration's zod object and each field's `meta`. */
export const fieldsOf = (schema: unknown): IntegrationField[] => describeFields(schema);

/** Only scalars stay, short: an event is a contract with the outside, never a whole object. */
const factsOf = (data: unknown): IntegrationFacts => {
  const facts: IntegrationFacts = {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) return facts;
  for (const [key, value] of Object.entries(data).slice(0, integrationLimits.facts)) {
    const name = key.slice(0, 100);
    if (value === null || typeof value === 'boolean') facts[name] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) facts[name] = value;
    else if (typeof value === 'string') facts[name] = value.slice(0, integrationLimits.factLength);
  }
  return facts;
};

const cryptoTools: IntegrationTools['crypto'] = {
  hmacSha256Hex: (key, value) => createHmac('sha256', key).update(value).digest('hex'),
  hmacSha256Base64: (key, value) => createHmac('sha256', key).update(value).digest('base64'),
  safeEqual(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    return left.length === right.length && timingSafeEqual(left, right);
  },
};

const changedMeanwhile = () =>
  new OperationError(
    'CONFLICT',
    'Someone changed this connection meanwhile. Reload and try again.',
    {
      reason: 'INTEGRATION_CHANGED',
    },
  );

const create = ({ services, config, events }: ServerServiceContext) => {
  const known = new Map<string, Known>();
  const keepers = new Set<(event: IntegrationReceived) => unknown>();
  const data = () => getService(services, database);
  const queue = () => getService(services, jobs);
  const box = () => findService(services, secrets);
  const path = () =>
    config.plugin.get<string>(['path'], '/api/integrations').replace(/\/+$/, '') ||
    '/api/integrations';
  /** A connection's address: the path (where `{owner}` stands for the row's owner) and its key. */
  const addressOf = (row: ConnectionRow) =>
    `${path().replaceAll('{owner}', encodeURIComponent(row.ownerId))}/${row.hook}`;

  const need = (id: string): Known => {
    const found = known.get(id);
    if (!found) throw new OperationError('NOT_FOUND', 'This app offers no such integration.');
    return found;
  };
  const organizationOf = (ctx: RequestContext) => {
    if (!ctx.organization)
      throw new OperationError(
        'BAD_REQUEST',
        'Integrations belong to an organization: choose one first.',
      );
    return ctx.organization.id;
  };
  /** The secret fields, opened; none when the box is missing or the value cannot be opened. */
  const opened = (row: ConnectionRow): Record<string, string> => {
    const sealer = box();
    if (!row.secrets || !sealer) return {};
    try {
      const value = JSON.parse(sealer.open(row.secrets, sealContext(row.ownerId, row.id)));
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };
  const plainOf = (row: ConnectionRow): Record<string, string> =>
    row.settings && typeof row.settings === 'object' && !Array.isArray(row.settings)
      ? (Object.fromEntries(
          Object.entries(row.settings).filter(([, value]) => typeof value === 'string'),
        ) as Record<string, string>)
      : {};
  const toolsOf = (row: ConnectionRow): IntegrationTools => ({
    secrets: opened(row),
    settings: plainOf(row),
    crypto: cryptoTools,
    now: Date.now(),
  });
  const view = (id: string, { definition }: Known, row?: ConnectionRow | null): IntegrationView => {
    const fields = fieldsOf(definition.settings);
    const kept = row ? opened(row) : {};
    return {
      id,
      label: definition.label,
      description: definition.description ?? null,
      fields,
      events: Object.entries(definition.inbound?.events ?? {}).map(([type, label]) => ({
        type,
        label,
      })),
      actions: Object.entries(definition.actions ?? {}).map(([action, item]) => ({
        id: action,
        label: item.label,
        description: item.description ?? null,
        fields: describeFields(item.input),
      })),
      connection: row
        ? {
            enabled: row.enabled,
            settings: plainOf(row),
            secrets: Object.fromEntries(
              fields.filter((field) => field.secret).map((field) => [field.key, !!kept[field.key]]),
            ),
            version: row.version,
            address: definition.inbound ? addressOf(row) : null,
            lastEventAt: row.lastEventAt?.toISOString() ?? null,
            updatedAt: row.updatedAt.toISOString(),
          }
        : null,
    };
  };
  const mine = (ctx: RequestContext, integration: string) =>
    tables(data().as(ctx)).integrationConnection.findFirst({ where: { integration } });
  /** The connection as the person last saw it (`expectedVersion`), else a conflict. */
  const current = async (ctx: RequestContext, integration: string, expectedVersion: number) => {
    const row = await mine(ctx, integration);
    if (!row) throw new OperationError('NOT_FOUND', 'This integration is not connected.');
    if (row.version !== expectedVersion) throw changedMeanwhile();
    return row;
  };
  const changed = async (ctx: RequestContext, row: ConnectionRow, values: object) => {
    const { count } = await tables(data().as(ctx)).integrationConnection.updateMany({
      where: { id: row.id, version: row.version },
      data: { ...values, version: row.version + 1, updatedById: ctx.user?.id ?? '' },
    });
    if (!count) throw changedMeanwhile();
    return mine(ctx, row.integration);
  };
  const enabled = async (
    ctx: RequestContext,
    input: { integration: string; expectedVersion: number },
    next: boolean,
  ) => {
    organizationOf(ctx);
    const entry = need(input.integration);
    const row = await current(ctx, input.integration, input.expectedVersion);
    return view(
      input.integration,
      entry,
      row.enabled === next ? row : await changed(ctx, row, { enabled: next }),
    );
  };

  const service = {
    /** Offers an integration (the file kind does it); answers its removal. */
    add(id: string, definition: IntegrationDefinition, plugin: string): () => void {
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id))
        throw new Error(
          `Integrations: "${id}" is no usable name (lowercase letters, digits and dashes).`,
        );
      const there = known.get(id);
      if (there)
        throw new Error(
          `Integrations: "${id}" comes twice (from the plugins ${there.plugin} and ${plugin}).`,
        );
      const entry = { plugin, definition };
      known.set(id, entry);
      return () => {
        if (known.get(id) === entry) known.delete(id);
      };
    },
    /**
     * Code that keeps its own copy of every event (KnightCMS records it as its own event): the job
     * that publishes an event waits for it and tries again when it fails, so it must take the same
     * event twice. A listener of `integrations.received` is not waited for. Returns the removal.
     */
    onReceived(keeper: (event: IntegrationReceived) => unknown): () => void {
      keepers.add(keeper);
      return () => {
        keepers.delete(keeper);
      };
    },
    /** What the app offers, for workflows: each integration's events and actions. */
    registry() {
      return [...known].map(([id, entry]) => {
        const { fields: _fields, connection: _connection, ...rest } = view(id, entry);
        return rest;
      });
    },
    /** The integrations the app offers and the request organization's connections. */
    async overview(ctx: RequestContext): Promise<IntegrationsOverview> {
      const secretsAvailable = !!box();
      if (!ctx.organization) return { items: [], secretsAvailable };
      const rows = await tables(data().as(ctx)).integrationConnection.findMany({});
      const items = [...known]
        .map(([id, entry]) =>
          view(
            id,
            entry,
            rows.find((row) => row.integration === id),
          ),
        )
        .sort((a, b) => a.label.localeCompare(b.label));
      return { items, secretsAvailable };
    },
    /**
     * Connects an integration or changes its fields. A secret field left empty keeps its value;
     * `expectedVersion` (the version the person saw) is needed once the connection exists.
     */
    async connect(
      ctx: RequestContext,
      input: { integration: string; settings: Record<string, string>; expectedVersion?: number },
    ): Promise<IntegrationView> {
      organizationOf(ctx);
      const entry = need(input.integration);
      const fields = fieldsOf(entry.definition.settings);
      const row = await mine(ctx, input.integration);
      if (row && row.version !== input.expectedVersion) throw changedMeanwhile();
      const kept = row ? opened(row) : {};
      const given: Record<string, string> = {};
      for (const field of fields) {
        const value = input.settings[field.key];
        if (typeof value === 'string' && value !== '') given[field.key] = value;
        else if (field.secret && kept[field.key]) given[field.key] = kept[field.key]!;
      }
      const parsed = (entry.definition.settings as unknown as ZodLike).safeParse(given);
      if (!parsed.success)
        throw new OperationError('BAD_REQUEST', 'Some fields need another look.', {
          reason: 'INTEGRATION_SETTINGS',
          issues: (parsed.error?.issues ?? []).map((issue) => ({
            path: issue.path.filter(
              (part): part is string | number =>
                typeof part === 'string' || typeof part === 'number',
            ),
            message: issue.message,
          })),
        });
      const values = (parsed.data ?? {}) as Record<string, unknown>;
      const settings: Record<string, string> = {};
      const secret: Record<string, string> = {};
      for (const field of fields) {
        const value = values[field.key];
        if (typeof value === 'string' && value)
          (field.secret ? secret : settings)[field.key] = value;
      }
      const sealer = box();
      if (Object.keys(secret).length && !sealer)
        throw new OperationError(
          'SERVICE_UNAVAILABLE',
          'The app keeps no secrets yet: it needs its secret box (BITAKIT_SECRETS_KEY).',
          { reason: 'NO_SECRETS' },
        );
      // Sealed for the row's owner, which the app decides (the organization unless it says
      // otherwise): a new row learns it from the database, in the same transaction.
      const sealedFor = (ownerId: string, id: string) =>
        Object.keys(secret).length
          ? sealer!.seal(JSON.stringify(secret), sealContext(ownerId, id))
          : '';
      if (row)
        return view(
          input.integration,
          entry,
          await changed(ctx, row, { settings, secrets: sealedFor(row.ownerId, row.id) }),
        );
      try {
        await (data().as(ctx) as unknown as Transactional).$transaction(async (tx) => {
          const made = await tables(tx).integrationConnection.create({
            data: {
              integration: input.integration,
              settings,
              secrets: '',
              hook: randomBytes(24).toString('base64url'),
              createdById: ctx.user?.id ?? '',
              updatedById: ctx.user?.id ?? '',
            },
          });
          const sealed = sealedFor(made.ownerId, made.id);
          if (sealed)
            await tables(tx).integrationConnection.updateMany({
              where: { id: made.id },
              data: { secrets: sealed },
            });
        });
      } catch (error) {
        // Connected by someone else at the same moment.
        if (await mine(ctx, input.integration)) throw changedMeanwhile();
        throw error;
      }
      return view(input.integration, entry, await mine(ctx, input.integration));
    },
    /** Paused: incoming events are answered and dropped, actions refuse. */
    pause: (ctx: RequestContext, input: { integration: string; expectedVersion: number }) =>
      enabled(ctx, input, false),
    resume: (ctx: RequestContext, input: { integration: string; expectedVersion: number }) =>
      enabled(ctx, input, true),
    /** Removes the connection and its keys; the events it received stay counted. */
    async disconnect(
      ctx: RequestContext,
      input: { integration: string; expectedVersion: number },
    ): Promise<void> {
      organizationOf(ctx);
      const row = await current(ctx, input.integration, input.expectedVersion);
      const { count } = await tables(data().as(ctx)).integrationConnection.deleteMany({
        where: { id: row.id, version: row.version },
      });
      if (!count) throw changedMeanwhile();
    },
    /**
     * One request a service sent to `<path>/<hook>`. Nothing is recorded before the integration
     * proved the signature. A paused connection, another type or an id seen before is answered
     * and dropped, so the service does not send it again.
     */
    async receive(input: {
      /** The owner named in the address, where the app's path holds `{owner}`. */
      owner?: string;
      hook: string;
      body: string;
      headers: Record<string, string>;
    }): Promise<{ handled: boolean; reason?: 'paused' | 'ignored' | 'duplicate' }> {
      const missing = () =>
        new OperationError('NOT_FOUND', 'Nothing is connected at this address.');
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(input.hook)) throw missing();
      const db = tables(data().trusted);
      const row = await db.integrationConnection.findFirst({
        where: { hook: input.hook, ...(input.owner ? { ownerId: input.owner } : {}) },
      });
      const entry = row ? known.get(row.integration) : undefined;
      const inbound = entry?.definition.inbound;
      if (!row || !inbound) throw missing();
      let verified: Awaited<ReturnType<typeof inbound.verify>>;
      try {
        verified = await inbound.verify(
          { headers: new Headers(input.headers), body: input.body },
          toolsOf(row),
        );
      } catch {
        verified = { ok: false };
      }
      if (!verified.ok || typeof verified.id !== 'string' || !verified.id)
        throw new OperationError('UNAUTHORIZED', 'The request is not signed by the service.');
      if (!row.enabled) return { handled: false, reason: 'paused' };
      if (!Object.hasOwn(inbound.events, verified.type))
        return { handled: false, reason: 'ignored' };
      const externalId = verified.id.slice(0, 200);
      const eventId = randomUUID();
      // The event and the job that publishes it are written together: one without the other never stays.
      const trusted = data().trusted as unknown as Transactional;
      try {
        await trusted.$transaction(async (tx) => {
          await tables(tx).integrationEvent.create({
            data: {
              id: eventId,
              ownerId: row.ownerId,
              integration: row.integration,
              externalId,
              type: verified.type,
              data: factsOf(verified.data),
            },
          });
          await queue().add(tx as never, publishJob as never, { eventId } as never, {
            owner: row.ownerId,
            key: eventId,
          });
        });
      } catch (error) {
        const seen = await db.integrationEvent.findFirst({
          where: { ownerId: row.ownerId, integration: row.integration, externalId },
        });
        if (seen) return { handled: false, reason: 'duplicate' };
        throw error;
      }
      await db.integrationConnection.updateMany({
        where: { id: row.id },
        data: { lastEventAt: new Date() },
      });
      void queue().kick();
      return { handled: true };
    },
    /** The job `integrations.publish`: tells the app about one recorded event. */
    async publish(ownerId: string, eventId: string): Promise<void> {
      const row = await tables(data().trusted).integrationEvent.findFirst({
        where: { id: eventId, ownerId },
      });
      if (!row) return;
      const received: IntegrationReceived = {
        ownerId: row.ownerId,
        organizationId: row.ownerId,
        integration: row.integration,
        type: row.type,
        id: row.externalId,
        data: factsOf(row.data),
        receivedAt: row.receivedAt.toISOString(),
      };
      for (const keeper of keepers) await keeper(received);
      await events.emit('integrations.received', received);
    },
    /** Runs one of an integration's actions with the organization's connection. */
    async run(
      ownerId: string,
      integration: string,
      action: string,
      input: unknown,
      signal?: AbortSignal,
    ): Promise<Record<string, unknown>> {
      const entry = need(integration);
      const step = entry.definition.actions?.[action];
      if (!step)
        throw new OperationError('NOT_FOUND', `${entry.definition.label} has no such action.`);
      const row = await tables(data().trusted).integrationConnection.findFirst({
        where: { ownerId, integration },
      });
      if (!row)
        throw new OperationError('CONFLICT', `Connect ${entry.definition.label} first.`, {
          reason: 'INTEGRATION_NOT_CONNECTED',
        });
      if (!row.enabled)
        throw new OperationError('CONFLICT', `${entry.definition.label} is paused.`, {
          reason: 'INTEGRATION_PAUSED',
        });
      const parsed = (step.input as unknown as ZodLike).safeParse(input);
      if (!parsed.success)
        throw new OperationError('BAD_REQUEST', 'The step needs other values.', {
          issues: (parsed.error?.issues ?? []).map((issue) => ({
            path: issue.path.filter(
              (part): part is string | number =>
                typeof part === 'string' || typeof part === 'number',
            ),
            message: issue.message,
          })),
        });
      const result = await step.run({ ...toolsOf(row), input: parsed.data, ownerId, signal });
      return result ?? {};
    },
  };
  return service;
};

export type Integrations = ReturnType<typeof create>;
export default defineService(create as never, {
  requires: ['data.database', 'jobs.queue'],
}) as ReturnType<typeof defineService<Integrations>>;
