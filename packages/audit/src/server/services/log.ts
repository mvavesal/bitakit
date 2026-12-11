import { getService, type RequestContext } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import {
  auditLimits,
  auditPeriods,
  operationsOf,
  type AuditActor,
  type AuditEventDefinition,
  type AuditEventInput,
  type AuditEventView,
  type AuditFact,
  type AuditFilter,
  type AuditPage,
} from '../../index.js';

// The log of an organization. Rows are only added. A request's rows are its organization's: the
// database keeps organizations apart (`@@owner` in the model file) and gives a new row its owner.

type Row = {
  id: string;
  ownerId: string;
  action: string;
  actorId: string;
  actorKind: string;
  actorName: string;
  via: string;
  subjectType: string;
  subjectId: string;
  subjectName: string;
  data: unknown;
  createdAt: Date;
};
type Where = {
  action?: string | { in: string[] };
  actorId?: string;
  subjectType?: string;
  subjectId?: string;
  createdAt?: { gte?: Date; lt?: Date };
};
type Rows = {
  findMany(args: {
    where?: Where;
    orderBy?: { createdAt: 'asc' | 'desc' };
    skip?: number;
    take?: number;
  }): Promise<Row[]>;
  count(args: { where?: Where }): Promise<number>;
  create(args: { data: Partial<Row> }): Promise<Row>;
  deleteMany(args: { where: Where }): Promise<{ count: number }>;
};
/** Where an event is written: the request's database, a transaction of it, or `trusted`. */
export type AuditTable = { auditEvent: unknown };
const rowsOf = (db: unknown) => (db as AuditTable).auditEvent as Rows;

const line = (value: unknown, max: number = auditLimits.name) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, max);
/** Who a request is: a person, an API key (`user.key`), or the system. */
export const actorOf = (ctx: Pick<RequestContext, 'user'>): AuditActor => {
  const user = ctx.user as { id: string; name?: string; key?: unknown } | null | undefined;
  if (!user) return { id: '', kind: 'system' };
  const kind = user.key ? 'key' : user.id.startsWith('system') ? 'system' : 'person';
  return { id: user.id, kind, ...(user.name ? { name: line(user.name) } : {}) };
};
const kept = (data: AuditEventInput['data']): Record<string, unknown> | null => {
  if (!data) return null;
  try {
    return JSON.stringify(data).length <= auditLimits.data ? data : { truncated: true };
  } catch {
    return null;
  }
};
const row = (event: AuditEventInput, actor: AuditActor): Partial<Row> => ({
  action: line(event.action, 120),
  actorId: actor.id,
  actorKind: actor.kind,
  actorName: actor.name ?? '',
  via: line(event.via, 80),
  subjectType: line(event.subject?.type, 80),
  subjectId: line(event.subject?.id, 191),
  subjectName: line(event.subject?.name),
  // A JSON column takes no plain null: an event without data leaves it out.
  ...(kept(event.data) ? { data: kept(event.data) } : {}),
});
const view = (found: Row): AuditEventView => ({
  id: found.id,
  action: found.action,
  actor: {
    id: found.actorId,
    kind:
      (['person', 'key', 'system'] as const).find((kind) => kind === found.actorKind) ?? 'person',
    ...(found.actorName ? { name: found.actorName } : {}),
  },
  via: found.via,
  subject: found.subjectType
    ? {
        type: found.subjectType,
        ...(found.subjectId ? { id: found.subjectId } : {}),
        ...(found.subjectName ? { name: found.subjectName } : {}),
      }
    : null,
  data:
    found.data && typeof found.data === 'object' ? (found.data as Record<string, unknown>) : null,
  createdAt: found.createdAt.toISOString(),
});

const create = ({ services }: { services: object }) => {
  const data = () => getService(services, database);
  const events = new Map<string, AuditEventDefinition>();

  const service = {
    /** Makes a plugin's event file known (the installer of the file kind calls it). */
    register(id: string, definition: AuditEventDefinition): () => void {
      if (events.has(id)) throw new Error(`Duplicate audit event "${id}".`);
      events.set(id, definition);
      return () => {
        events.delete(id);
      };
    },
    /** The actions plugins declared, for the log's filter. Code may record others. */
    actions(): { action: string; label: string }[] {
      return [...events.entries()]
        .map(([action, { label }]) => ({ action, label }))
        .sort((a, b) => a.action.localeCompare(b.action));
    },
    /** Whether any event file waits for this operation. */
    waitsFor(operation: string): boolean {
      for (const definition of events.values())
        if (operationsOf(definition).includes(operation)) return true;
      return false;
    },
    /**
     * Records what the event files say about an operation that succeeded. Never throws: a file
     * that fails is logged by its id, and the operation is not undone because a row was not kept.
     */
    async observed(fact: AuditFact): Promise<void> {
      if (!fact.ctx.organization) return;
      for (const [action, definition] of events) {
        if (!operationsOf(definition).includes(fact.operation)) continue;
        try {
          const built = definition.build ? definition.build(fact) : {};
          if (built) await service.record(fact.ctx, { ...built, action });
        } catch (error) {
          console.error(`[bitakit] Audit event "${action}" failed.`, error);
        }
      }
    },
    /**
     * Adds an event to the log of the request's organization; who did it comes from the request.
     * Pass the transaction of the change as `db` so both are kept or neither.
     */
    async record(ctx: RequestContext, event: AuditEventInput, db?: AuditTable): Promise<void> {
      if (!ctx.organization) throw new Error('An audit event belongs to an organization.');
      await rowsOf(db ?? data().as(ctx)).create({ data: row(event, actorOf(ctx)) });
    },
    /** Trusted: an event of work no request did (a job, a webhook): it names owner and actor. */
    async recordAs(
      who: { ownerId: string; actor?: AuditActor },
      event: AuditEventInput,
      db?: AuditTable,
    ): Promise<void> {
      await rowsOf(db ?? data().trusted).create({
        data: {
          ...row(event, who.actor ?? { id: 'system', kind: 'system' }),
          ownerId: who.ownerId,
        },
      });
    },
    /** The events of the request's organization, newest first unless asked otherwise. */
    async list(
      ctx: RequestContext,
      input: {
        filter?: AuditFilter;
        sort?: 'newest' | 'oldest';
        page?: number;
        pageSize?: number;
      } = {},
    ): Promise<AuditPage> {
      const page = Math.max(1, Math.floor(input.page ?? 1));
      const pageSize = Math.min(auditLimits.pageSize, Math.max(1, input.pageSize ?? 25));
      if (!ctx.organization) return { items: [], total: 0, page, pageSize };
      const filter = input.filter ?? {};
      const days = auditPeriods.find((period) => period === filter.days);
      const where: Where = {
        ...(filter.action === undefined
          ? {}
          : {
              action:
                typeof filter.action === 'string' ? filter.action : { in: [...filter.action] },
            }),
        ...(filter.actorId ? { actorId: filter.actorId } : {}),
        ...(filter.subjectType ? { subjectType: filter.subjectType } : {}),
        ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
        ...(days ? { createdAt: { gte: new Date(Date.now() - days * 86_400_000) } } : {}),
      };
      const rows = rowsOf(data().as(ctx));
      const [items, total] = await Promise.all([
        rows.findMany({
          where,
          orderBy: { createdAt: input.sort === 'oldest' ? 'asc' : 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        rows.count({ where }),
      ]);
      return { items: items.map(view), total, page, pageSize };
    },
    /** Trusted: removes events older than `days` (default: a year). A scheduler calls it. */
    async cleanup(days: number = auditLimits.retentionDays): Promise<number> {
      const before = new Date(Date.now() - days * 86_400_000);
      return (await rowsOf(data().trusted).deleteMany({ where: { createdAt: { lt: before } } }))
        .count;
    },
  };
  return service;
};

export type AuditLog = ReturnType<typeof create>;
export default defineService(create as never, { requires: ['data.database'] }) as ReturnType<
  typeof defineService<AuditLog>
>;
