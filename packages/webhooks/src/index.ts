import {
  expandContributions,
  serviceKey,
  type DiscoveredFile,
  type RequestContext,
  type Services,
} from '@bitakit/core';
import type { Webhooks } from './server/services/endpoints.js';

export type { Webhooks } from './server/services/endpoints.js';
/** The webhooks of the app: `getService(services, webhooks).emit(ownerId, 'notes.shared', data)`. */
export const webhooks = serviceKey<Webhooks>('webhooks.endpoints');
/** The permission that manages an organization's webhooks. */
export const manageWebhooks = { webhooks: ['manage'] } as const;

export type WebhookTrigger = { operation: string } | { event: string };
/** What an event file sees: the operation that succeeded or the app event that fired. */
export type WebhookFact = {
  operation?: string;
  event?: string;
  input?: unknown;
  result?: unknown;
  data?: unknown;
  ctx?: RequestContext;
};
/** What goes out: the organization it belongs to and the public data of the event. */
export type WebhookOut = { organizationId: string; data: Record<string, unknown> };
export type WebhookEventDefinition = {
  kind: 'webhook-event';
  /** English, for the list a person picks events from. */
  label: string;
  description?: string;
  on: WebhookTrigger | readonly WebhookTrigger[];
  /**
   * The public data of the event, or null when this call sends nothing. It is a contract with
   * the outside: ids, names and states the receiver may know; never a secret, never a whole row.
   */
  build(
    fact: WebhookFact,
    tools: { services: Services },
  ): WebhookOut | null | Promise<WebhookOut | null>;
};
/**
 * An event the app offers to the outside: `<plugin>/server/contributions/webhook-events/<name>.ts`.
 * Its name is `<plugin>.<name>` (`notes.shared`). The plugin the event is about declares it.
 */
export function defineWebhookEvent(
  event: Omit<WebhookEventDefinition, 'kind'>,
): WebhookEventDefinition {
  return { ...event, kind: 'webhook-event' };
}
export const triggersOf = (event: Pick<WebhookEventDefinition, 'on'>): WebhookTrigger[] =>
  Array.isArray(event.on) ? [...event.on] : [event.on as WebhookTrigger];

export type DiscoveredWebhookEvent = { id: string; definition: WebhookEventDefinition };
const isEvent = (value: unknown) =>
  !!value && typeof value === 'object' && 'kind' in value && value.kind === 'webhook-event';
export function discoverWebhookEvents(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredWebhookEvent[] {
  return expandContributions(files, isEvent).map(({ value, path }) => ({
    id: [module, ...path].filter(Boolean).join('.'),
    definition: value as WebhookEventDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'webhook-events': DiscoveredWebhookEvent;
  }
}

/** The body of every delivery. `id` is the delivery's id (the same on every try). */
export type WebhookEnvelope = {
  id: string;
  event: string;
  createdAt: string;
  organizationId: string;
  data: Record<string, unknown>;
};
/** A webhook as the people who manage it see it. The secret is never part of it. */
export type WebhookView = {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: 'active' | 'paused';
  lastDelivery: { at: string; ok: boolean; httpStatus: number | null } | null;
  createdAt: string;
};
export type WebhookDeliveryView = {
  id: string;
  webhookId: string;
  event: string;
  redeliveryOf: string | null;
  state: 'waiting' | 'sent' | 'failed';
  attempts: number;
  httpStatus: number | null;
  durationMs: number | null;
  error: string | null;
  excerpt: string | null;
  createdAt: string;
};
/** The test event of "Send test"; every webhook receives it, whatever it listens to. */
export const pingEvent = 'ping';
/** Listens to every event the app offers. */
export const everyEvent = '*';
export const webhookLimits = {
  perOrganization: 20,
  name: 80,
  events: 100,
  payload: 256 * 1024,
  pageSize: 100,
  /** Tries of one delivery: about a day in all. */
  retry: { attempts: 8, delayMs: 30_000, factor: 4, capMs: 6 * 3600_000 },
} as const;
