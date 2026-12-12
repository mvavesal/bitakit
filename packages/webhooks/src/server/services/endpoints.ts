import { randomUUID } from 'node:crypto';
import { getService, type RequestContext, type ServiceContext } from '@bitakit/core';
import { defineService, OperationError } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { jobs } from '@bitakit/jobs';
import { secrets } from '@bitakit/secrets';
import {
  checkTarget,
  deliver,
  deliveryErrors,
  deliveryLimits,
  newWebhookSecret,
  signedHeaders,
  type DeliveryResult,
  type Resolver,
} from '../../delivery.js';
import {
  everyEvent,
  pingEvent,
  triggersOf,
  webhookLimits,
  type WebhookDeliveryView,
  type WebhookEnvelope,
  type WebhookEventDefinition,
  type WebhookFact,
  type WebhookTrigger,
  type WebhookView,
} from '../../index.js';

// The webhooks of each organization. A request's rows are its organization's: the database keeps
// organizations apart (`@@owner` in the model file). Sending happens in a job per delivery, so an
// event is not lost and a slow receiver holds up nobody else (one lane per webhook).

type WebhookRow = {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  events: unknown;
  status: string;
  secret: string;
  createdById: string;
  lastDeliveryAt: Date | null;
  lastDeliveryOk: boolean | null;
  lastDeliveryCode: number | null;
  createdAt: Date;
};
type DeliveryRow = {
  id: string;
  ownerId: string;
  webhookId: string;
  event: string;
  redeliveryOf: string | null;
  state: string;
  attempts: number;
  httpStatus: number | null;
  durationMs: number | null;
  error: string | null;
  excerpt: string | null;
  payload: unknown;
  createdAt: Date;
};
type Table<Row> = {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  count(args: object): Promise<number>;
  create(args: { data: object }): Promise<Row>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = { webhook: Table<WebhookRow>; webhookDelivery: Table<DeliveryRow> };
type Transactional = { $transaction<T>(work: (tx: unknown) => Promise<T>): Promise<T> };
const tables = (db: unknown) => db as Db;

/** What a person may set on a webhook. */
export type WebhookInput = {
  name: string;
  url: string;
  events: readonly string[];
  status?: 'active' | 'paused';
};
/**
 * A refused request of a person, as the operation answers it: `message` says what to change,
 * `reason` is `WEBHOOK_NOT_FOUND`, `WEBHOOK_LIMIT`, `WEBHOOK_INVALID`, `WEBHOOK_TARGET` or
 * `WEBHOOK_NO_SECRETS`.
 */
export class WebhookError extends OperationError {
  constructor(code: 'NOT_FOUND' | 'LIMIT' | 'INVALID' | 'TARGET' | 'NO_SECRETS', message: string) {
    super(
      code === 'NOT_FOUND'
        ? 'NOT_FOUND'
        : code === 'LIMIT'
          ? 'CONFLICT'
          : code === 'NO_SECRETS'
            ? 'SERVICE_UNAVAILABLE'
            : 'BAD_REQUEST',
      message,
      {
        reason: `WEBHOOK_${code}`,
        ...(code === 'TARGET' ? { issues: [{ path: ['url'], message }] } : {}),
      },
    );
    this.name = 'WebhookError';
  }
}
/** The job that sends one delivery: `server/contributions/jobs/deliver.ts`. */
export const deliverJob = 'webhooks.deliver';

const eventsOf = (row: Pick<WebhookRow, 'events'>): string[] =>
  Array.isArray(row.events) ? row.events.filter((event) => typeof event === 'string') : [];
const view = (row: WebhookRow): WebhookView => ({
  id: row.id,
  name: row.name,
  url: row.url,
  events: eventsOf(row),
  status: row.status === 'paused' ? 'paused' : 'active',
  lastDelivery: row.lastDeliveryAt
    ? {
        at: row.lastDeliveryAt.toISOString(),
        ok: !!row.lastDeliveryOk,
        httpStatus: row.lastDeliveryCode,
      }
    : null,
  createdAt: row.createdAt.toISOString(),
});
const deliveryView = (row: DeliveryRow): WebhookDeliveryView => ({
  id: row.id,
  webhookId: row.webhookId,
  event: row.event,
  redeliveryOf: row.redeliveryOf,
  state: row.state === 'sent' ? 'sent' : row.state === 'failed' ? 'failed' : 'waiting',
  attempts: row.attempts,
  httpStatus: row.httpStatus,
  durationMs: row.durationMs,
  error: row.error,
  excerpt: row.excerpt,
  createdAt: row.createdAt.toISOString(),
});
const sealContext = (ownerId: string, id: string) => `webhook:${ownerId}:${id}`;

const create = ({ services, config, events }: ServiceContext) => {
  const data = () => getService(services, database);
  const queue = () => getService(services, jobs);
  const box = () => {
    try {
      return getService(services, secrets);
    } catch {
      throw new WebhookError(
        'NO_SECRETS',
        'Webhooks need the app’s secret box (`src/server/services/secrets.ts`).',
      );
    }
  };
  const option = <T>(key: string, fallback: T) => config.plugin.get<T>([key], fallback);
  const transport = () => ({
    allowLoopback: option('allowLoopback', process.env.NODE_ENV !== 'production'),
    timeoutMs: option('timeoutMs', deliveryLimits.timeoutMs as number),
    prefix: option<string | undefined>('headerPrefix', undefined),
    userAgent: option<string | undefined>('userAgent', undefined),
  });
  /** Tests answer DNS themselves. */
  let resolver: Resolver | undefined;
  const offered = new Map<string, WebhookEventDefinition>();

  const checked = (input: WebhookInput) => {
    const name = String(input.name ?? '').trim();
    if (!name || name.length > webhookLimits.name)
      throw new WebhookError('INVALID', 'Give the webhook a name of up to 80 characters.');
    const events = [...new Set(input.events)];
    if (!events.length || events.length > webhookLimits.events)
      throw new WebhookError('INVALID', 'Choose at least one event.');
    for (const event of events)
      if (event !== everyEvent && !offered.has(event))
        throw new WebhookError('INVALID', `The app has no event "${event}".`);
    const target = checkTarget(input.url, { allowLoopback: transport().allowLoopback });
    if (!target.ok) throw new WebhookError('TARGET', target.reason);
    const url = target.url.toString();
    return { name, url, events, status: input.status === 'paused' ? 'paused' : 'active' };
  };
  const send = async (row: WebhookRow, delivery: DeliveryRow, signal?: AbortSignal) => {
    const { allowLoopback, timeoutMs, prefix, userAgent } = transport();
    let secret: string;
    try {
      secret = box().open(row.secret, sealContext(row.ownerId, row.id));
    } catch {
      return {
        ok: false,
        httpStatus: null,
        durationMs: 0,
        error: deliveryErrors.secret,
        excerpt: null,
      } satisfies DeliveryResult;
    }
    const body = JSON.stringify(delivery.payload);
    return deliver({
      url: row.url,
      body,
      headers: signedHeaders({
        secret,
        event: delivery.event,
        deliveryId: delivery.id,
        body,
        prefix,
        userAgent,
      }),
      allowLoopback,
      timeoutMs,
      ...(resolver ? { resolver } : {}),
      ...(signal ? { signal } : {}),
    });
  };
  const noted = async (
    row: WebhookRow,
    delivery: DeliveryRow,
    result: DeliveryResult,
    last: boolean,
  ) => {
    const db = tables(data().trusted);
    await db.webhookDelivery.updateMany({
      where: { id: delivery.id, ownerId: row.ownerId },
      data: {
        state: result.ok ? 'sent' : last ? 'failed' : 'waiting',
        attempts: delivery.attempts + 1,
        httpStatus: result.httpStatus,
        durationMs: result.durationMs,
        error: result.error,
        excerpt: result.excerpt,
      },
    });
    await db.webhook.updateMany({
      where: { id: row.id, ownerId: row.ownerId },
      data: {
        lastDeliveryAt: new Date(),
        lastDeliveryOk: result.ok,
        lastDeliveryCode: result.httpStatus,
      },
    });
  };
  const queued = async (
    row: WebhookRow,
    event: string,
    payload: WebhookEnvelope,
    redeliveryOf?: string,
  ) => {
    const db = data().trusted;
    await tables(db).webhookDelivery.create({
      data: {
        id: payload.id,
        ownerId: row.ownerId,
        webhookId: row.id,
        event,
        payload,
        ...(redeliveryOf ? { redeliveryOf } : {}),
      },
    });
    await queue().add(db as never, deliverJob as never, { deliveryId: payload.id } as never, {
      owner: row.ownerId,
      key: payload.id,
      lane: `webhook:${row.id}`,
    });
  };
  const own = async (ctx: RequestContext, id: string) => {
    const row = await tables(data().as(ctx)).webhook.findFirst({ where: { id } });
    if (!row) throw new WebhookError('NOT_FOUND', 'This webhook no longer exists.');
    return row;
  };

  const service = {
    /** Makes a plugin's event file known (the installer of the file kind calls it). */
    register(id: string, definition: WebhookEventDefinition): () => void {
      if (offered.has(id) || id === pingEvent) throw new Error(`Duplicate webhook event "${id}".`);
      offered.set(id, definition);
      const stops = triggersOf(definition)
        .filter((on): on is { event: string } => 'event' in on)
        .map(({ event }) =>
          events.on(
            event as never,
            ((fired: { data?: unknown }) => {
              void service.observed({ event }, { event, data: fired?.data });
            }) as never,
          ),
        );
      return () => {
        offered.delete(id);
        for (const stop of stops) stop();
      };
    },
    /** The events the app offers, for the list a person picks from. */
    events(): { event: string; label: string; description?: string }[] {
      return [...offered.entries()]
        .map(([event, { label, description }]) => ({
          event,
          label,
          ...(description ? { description } : {}),
        }))
        .sort((a, b) => a.event.localeCompare(b.event));
    },
    /** Whether any event file waits for this operation. */
    waitsFor(operation: string): boolean {
      for (const definition of offered.values())
        if (triggersOf(definition).some((on) => 'operation' in on && on.operation === operation))
          return true;
      return false;
    },
    /**
     * Hands a fact to the event files that wait for it and sends what they build. Never throws:
     * a file that fails is logged by its name; what it watched is not undone.
     */
    async observed(trigger: WebhookTrigger, fact: WebhookFact): Promise<void> {
      const same = (on: WebhookTrigger) =>
        'operation' in on
          ? 'operation' in trigger && on.operation === trigger.operation
          : 'event' in trigger && on.event === trigger.event;
      for (const [event, definition] of offered) {
        if (!triggersOf(definition).some(same)) continue;
        try {
          const out = await definition.build(fact, { services: services as never });
          if (out) await service.emit(out.organizationId, event, out.data);
        } catch (error) {
          console.error(`[bitakit] Webhook event "${event}" failed.`, error);
        }
      }
    },
    /**
     * Trusted: sends an event to every active webhook of the organization that listens to it.
     * Answers how many deliveries were queued. Each is a job, tried again for about a day.
     */
    async emit(
      ownerId: string,
      event: string,
      eventData: Record<string, unknown>,
    ): Promise<number> {
      const rows = await tables(data().trusted).webhook.findMany({
        where: { ownerId, status: 'active' },
      });
      const listening = rows.filter((row) => {
        const events = eventsOf(row);
        return events.includes(everyEvent) || events.includes(event);
      });
      if (!listening.length) return 0;
      const createdAt = new Date().toISOString();
      if (JSON.stringify(eventData).length > webhookLimits.payload)
        throw new Error(`The data of webhook event "${event}" is too large.`);
      for (const row of listening)
        await queued(row, event, {
          id: randomUUID(),
          event,
          createdAt,
          organizationId: ownerId,
          data: eventData,
        });
      void queue().kick();
      return listening.length;
    },
    /** The job's work: one try of one delivery. Throws when it must be tried again. */
    async attempt(
      ownerId: string,
      deliveryId: string,
      last: boolean,
      signal?: AbortSignal,
    ): Promise<'sent' | 'gone'> {
      const db = tables(data().trusted);
      const delivery = await db.webhookDelivery.findFirst({ where: { id: deliveryId, ownerId } });
      if (!delivery || delivery.state === 'sent') return 'gone';
      const row = await db.webhook.findFirst({ where: { id: delivery.webhookId, ownerId } });
      if (!row || row.status !== 'active') {
        await db.webhookDelivery.updateMany({
          where: { id: deliveryId, ownerId },
          data: { state: 'failed', error: 'The webhook is paused or removed.' },
        });
        return 'gone';
      }
      const result = await send(row, delivery, signal);
      await noted(row, delivery, result, last);
      if (!result.ok) throw new Error(result.error ?? 'The delivery failed.');
      return 'sent';
    },

    /** The webhooks of the request's organization. */
    async list(ctx: RequestContext): Promise<WebhookView[]> {
      if (!ctx.organization) return [];
      const rows = await tables(data().as(ctx)).webhook.findMany({ orderBy: { createdAt: 'asc' } });
      return rows.map(view);
    },
    /** Adds a webhook. The secret is answered here once and never again. */
    async create(
      ctx: RequestContext,
      input: WebhookInput,
    ): Promise<{ webhook: WebhookView; secret: string }> {
      if (!ctx.organization)
        throw new WebhookError('INVALID', 'A webhook belongs to an organization.');
      const values = checked(input);
      const db = tables(data().as(ctx));
      if ((await db.webhook.count({})) >= webhookLimits.perOrganization)
        throw new WebhookError(
          'LIMIT',
          `An organization has up to ${webhookLimits.perOrganization} webhooks.`,
        );
      const secret = newWebhookSecret();
      const sealer = box();
      // Sealed for the row's owner, which the app decides (the organization unless its database
      // says otherwise, e.g. a workspace): a new row learns it from the database, in the same
      // transaction. Deliveries open the secret with that owner.
      const row = await (data().as(ctx) as unknown as Transactional).$transaction(async (tx) => {
        const made = await tables(tx).webhook.create({
          data: { id: randomUUID(), ...values, secret: '', createdById: ctx.user?.id ?? '' },
        });
        const sealed = sealer.seal(secret, sealContext(made.ownerId, made.id));
        await tables(tx).webhook.updateMany({ where: { id: made.id }, data: { secret: sealed } });
        return { ...made, secret: sealed };
      });
      return { webhook: view(row), secret };
    },
    async update(ctx: RequestContext, id: string, input: WebhookInput): Promise<WebhookView> {
      await own(ctx, id);
      await tables(data().as(ctx)).webhook.updateMany({ where: { id }, data: checked(input) });
      return view(await own(ctx, id));
    },
    /** Removes a webhook and what was sent to it. */
    async remove(ctx: RequestContext, id: string): Promise<void> {
      await own(ctx, id);
      await tables(data().as(ctx)).webhook.deleteMany({ where: { id } });
    },
    /** A new secret; the old one stops working at once. Answered once. */
    async renewSecret(ctx: RequestContext, id: string): Promise<{ secret: string }> {
      const row = await own(ctx, id);
      const secret = newWebhookSecret();
      await tables(data().as(ctx)).webhook.updateMany({
        where: { id },
        data: { secret: box().seal(secret, sealContext(row.ownerId, id)) },
      });
      return { secret };
    },
    /** Sends the test event now and answers how it went. Works for a paused webhook too. */
    async test(ctx: RequestContext, id: string): Promise<WebhookDeliveryView> {
      const row = await own(ctx, id);
      const payload: WebhookEnvelope = {
        id: randomUUID(),
        event: pingEvent,
        createdAt: new Date().toISOString(),
        organizationId: row.ownerId,
        data: { webhookId: row.id },
      };
      const db = tables(data().as(ctx));
      const delivery = await db.webhookDelivery.create({
        data: { id: payload.id, webhookId: row.id, event: pingEvent, payload },
      });
      await noted(row, delivery, await send(row, delivery), true);
      return deliveryView((await db.webhookDelivery.findFirst({ where: { id: payload.id } }))!);
    },
    /** What was sent to one webhook, newest first. */
    async deliveries(
      ctx: RequestContext,
      id: string,
      input: { page?: number; pageSize?: number } = {},
    ): Promise<{ items: WebhookDeliveryView[]; total: number; page: number; pageSize: number }> {
      await own(ctx, id);
      const page = Math.max(1, Math.floor(input.page ?? 1));
      const pageSize = Math.min(webhookLimits.pageSize, Math.max(1, input.pageSize ?? 25));
      const db = tables(data().as(ctx));
      const where = { webhookId: id };
      const [items, total] = await Promise.all([
        db.webhookDelivery.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.webhookDelivery.count({ where }),
      ]);
      return { items: items.map(deliveryView), total, page, pageSize };
    },
    /** Sends a delivery's body again, as a new delivery with a new signature. */
    async resend(ctx: RequestContext, deliveryId: string): Promise<{ id: string }> {
      const delivery = await tables(data().as(ctx)).webhookDelivery.findFirst({
        where: { id: deliveryId },
      });
      if (!delivery) throw new WebhookError('NOT_FOUND', 'This delivery no longer exists.');
      const row = await own(ctx, delivery.webhookId);
      const payload = { ...(delivery.payload as WebhookEnvelope), id: randomUUID() };
      await queued(row, delivery.event, payload, delivery.id);
      void queue().kick();
      return { id: payload.id };
    },
    /** Trusted: removes deliveries older than `days` (default 30). A scheduler calls it. */
    async cleanup(days = 30): Promise<number> {
      const before = new Date(Date.now() - days * 86_400_000);
      return (
        await tables(data().trusted).webhookDelivery.deleteMany({
          where: { createdAt: { lt: before } },
        })
      ).count;
    },
    /** For tests: answers DNS instead of the system. */
    useResolver(next: Resolver | undefined): void {
      resolver = next;
    },
  };
  return service;
};

export type Webhooks = ReturnType<typeof create>;
export default defineService(create as never, {
  requires: ['data.database', 'jobs.queue'],
}) as ReturnType<typeof defineService<Webhooks>>;
