import {
  expandContributions,
  serviceKey,
  type DescribedField,
  type DiscoveredFile,
} from '@bitakit/core';
import type { ZodType } from 'zod';
import type { Integrations } from './server/services/connections.js';

// Integrations: an organization's connections to outside services. Each integration is a server
// file of any plugin, `server/contributions/integrations/<name>.ts`: the fields a connection needs
// (secret ones are kept sealed), the signed requests the service sends, and the actions it offers
// to workflows. This entry is browser-safe: the shapes, the file kind and the keys.

export type { Integrations } from './server/services/connections.js';
/** The connections: `getService(services, integrations).run(ownerId, 'stripe', 'checkout-link', input)`. */
export const integrations = serviceKey<Integrations>('integrations.connections');
/** The permission that manages an organization's integrations: who connects, pauses and disconnects. */
export const manageIntegrations = { integrations: ['manage'] } as const;
/** The system caller the incoming route runs as: it never comes from a request. */
export const integrationsCaller = 'integrations.receive';

export const integrationLimits = {
  /** The largest request a service may send, in bytes. */
  maxBytes: 512 * 1024,
  /** The longest value of one field. */
  fieldLength: 2000,
  /** The most facts an event keeps, and the longest text of one. */
  facts: 30,
  factLength: 500,
} as const;

/** A request a service sent, as `verify` sees it: its headers and its body exactly as received. */
export type IncomingRequest = { headers: Headers; body: string };
/** What `verify` and an action work with. */
export type IntegrationTools = {
  /** The connection's secret fields, opened. */
  secrets: Record<string, string>;
  /** Its other fields. */
  settings: Record<string, string>;
  crypto: {
    hmacSha256Hex(key: string, text: string): string;
    hmacSha256Base64(key: string, text: string): string;
    /** Compares in constant time. */
    safeEqual(a: string, b: string): boolean;
  };
  /** Milliseconds since 1970. */
  now: number;
};
/** The plain facts of an event: a few scalars, never a whole object, never card data or addresses. */
export type IntegrationFacts = Record<string, string | number | boolean | null>;
export type Verified =
  | { ok: false }
  | {
      ok: true;
      /** The service's own id of the event: the same id twice counts once. */
      id: string;
      type: string;
      data?: IntegrationFacts;
    };

/** Something a workflow (or code) can do with a connection. */
export type IntegrationAction = {
  /** English, for the list a person picks steps from. */
  label: string;
  description?: string;
  input: ZodType;
  run(
    context: IntegrationTools & { input: any; ownerId: string; signal?: AbortSignal },
  ): Record<string, unknown> | void | Promise<Record<string, unknown> | void>;
};

/** An integration: `server/contributions/integrations/<name>.ts`, its id is the file name. */
export type IntegrationDefinition = {
  /** English: "Stripe". */
  label: string;
  description?: string;
  /**
   * The connection's fields: a zod object of strings. Each field may carry
   * `.meta({ title, description, placeholder, secret: true })`; secret fields are sealed.
   */
  settings: ZodType;
  /** The service's signed requests: the event types that count and how to check one. */
  inbound?: {
    /** `{ 'invoice.paid': 'Invoice paid' }`: other types are answered and dropped. */
    events: Record<string, string>;
    verify(request: IncomingRequest, tools: IntegrationTools): Verified | Promise<Verified>;
  };
  actions?: Record<string, IntegrationAction>;
};
export const defineIntegration = <Definition extends IntegrationDefinition>(
  definition: Definition,
): Definition => definition;
export const isIntegration = (value: unknown): value is IntegrationDefinition =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as { label?: unknown }).label === 'string' &&
  typeof (value as { settings?: { safeParse?: unknown } }).settings?.safeParse === 'function';
export type DiscoveredIntegration = {
  id: string;
  plugin: string;
  definition: IntegrationDefinition;
};
/** An integration's id is its file name (`stripe`): connections and incoming addresses keep it. */
export function discoverIntegrations(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredIntegration[] {
  return expandContributions(files, isIntegration).map(({ value, path }) => ({
    id: path.join('-'),
    plugin: module,
    definition: value as IntegrationDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    integrations: DiscoveredIntegration;
  }
}

/** One field of a connection or of an action, as the screen shows it (`describeFields`). */
export type IntegrationField = DescribedField;
export type IntegrationConnectionView = {
  enabled: boolean;
  /** The fields that are not secret. */
  settings: Record<string, string>;
  /** Which secret fields hold a value; the values themselves are never answered. */
  secrets: Record<string, boolean>;
  version: number;
  /** Where the service sends its requests, from the app's address on: `/api/integrations/<key>`. */
  address: string | null;
  lastEventAt: string | null;
  updatedAt: string;
};
export type IntegrationView = {
  id: string;
  label: string;
  description: string | null;
  fields: IntegrationField[];
  events: { type: string; label: string }[];
  /** What it offers to workflows; `fields` are an action's input. */
  actions: { id: string; label: string; description: string | null; fields: IntegrationField[] }[];
  connection: IntegrationConnectionView | null;
};
export type IntegrationsOverview = {
  items: IntegrationView[];
  /** False when the app has no secret box: secret fields cannot be kept. */
  secretsAvailable: boolean;
};
/** The event `integrations.received`: one request a service sent, checked and counted once. */
export type IntegrationReceived = {
  /** Whose connection it is: the organization, unless the app keeps the rows of another owner. */
  ownerId: string;
  /** The same as `ownerId`, for listeners written before it. */
  organizationId: string;
  integration: string;
  type: string;
  /** The service's own id of the event. */
  id: string;
  data: IntegrationFacts;
  receivedAt: string;
};
