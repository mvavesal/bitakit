import {
  expandContributions,
  serviceKey,
  type DiscoveredFile,
  type RequestContext,
} from '@bitakit/core';
import type { AuditLog } from './server/services/log.js';

export type { AuditLog } from './server/services/log.js';
/** The log: `getService(services, audit).record(ctx, { action: 'notes.shared', subject })`. */
export const audit = serviceKey<AuditLog>('audit.log');
/** The permission that reads an organization's log. */
export const readAudit = { audit: ['read'] } as const;

export type AuditActor = { id: string; kind: 'person' | 'key' | 'system'; name?: string };
/** What an event is about: a kind of thing, its id and the name people know it by. */
export type AuditSubject = { type: string; id?: string; name?: string };
/** One event to record. `data`: names, ids, names of changed fields; never values or secrets. */
export type AuditEventInput = {
  action: string;
  subject?: AuditSubject | null;
  data?: Record<string, unknown> | null;
  /** An outside app the person acted through. */
  via?: string | null;
};

/** What an event file sees: the operation that succeeded, with its input, result and request. */
export type AuditFact = { operation: string; input: unknown; result: unknown; ctx: RequestContext };
export type AuditEventDefinition = {
  kind: 'audit-event';
  /** English, for the log's filter and rows; the app may translate it (`<plugin>.audit.<file>`). */
  label: string;
  /** The server operation(s) whose success is recorded. */
  on: { operation: string } | readonly { operation: string }[];
  /** What to keep of it, or null when this call is not worth a row. Default: the action alone. */
  build?(fact: AuditFact): Omit<AuditEventInput, 'action'> | null;
};
/**
 * An event worth keeping: `<plugin>/server/contributions/audit-events/<name>.ts`. Its action is
 * `<plugin>.<name>`. The plugin an event is about declares it, so nothing else in the app calls
 * the log for it. Recorded after the operation succeeded, for the organization of its request.
 */
export function defineAuditEvent(event: Omit<AuditEventDefinition, 'kind'>): AuditEventDefinition {
  return { ...event, kind: 'audit-event' };
}
export const operationsOf = (event: Pick<AuditEventDefinition, 'on'>): string[] =>
  (Array.isArray(event.on) ? event.on : [event.on as { operation: string }]).map(
    (on) => on.operation,
  );

export type DiscoveredAuditEvent = { id: string; definition: AuditEventDefinition };
const isEvent = (value: unknown) =>
  !!value && typeof value === 'object' && 'kind' in value && value.kind === 'audit-event';
export function discoverAuditEvents(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredAuditEvent[] {
  return expandContributions(files, isEvent).map(({ value, path }) => ({
    id: [module, ...path].filter(Boolean).join('.'),
    definition: value as AuditEventDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'audit-events': DiscoveredAuditEvent;
  }
}

/** One event as the log shows it. */
export type AuditEventView = {
  id: string;
  action: string;
  actor: AuditActor;
  via: string;
  subject: AuditSubject | null;
  data: Record<string, unknown> | null;
  createdAt: string;
};
export type AuditPage = { items: AuditEventView[]; total: number; page: number; pageSize: number };
/** The windows the log's time filter offers, in days back from now. */
export const auditPeriods = [1, 3, 7, 30, 90] as const;
export type AuditFilter = {
  action?: string | readonly string[];
  actorId?: string;
  subjectType?: string;
  subjectId?: string;
  /** Only events of the last days (one of `auditPeriods`). */
  days?: (typeof auditPeriods)[number];
};
export const auditLimits = { pageSize: 100, data: 8192, name: 200, retentionDays: 365 } as const;
