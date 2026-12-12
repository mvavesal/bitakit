import type { AuthPaths, AuthSignInOptions } from './auth-navigation.js';
import type { Translator } from './definitions.js';
export type AuthSnapshot = {
  user: { id: string; name?: string; email?: string } | null;
  /** The active organization, when the provider tracks one; scopes organization settings. */
  organizationId?: string | null;
  pending: boolean;
  error: unknown;
};
export interface AuthService {
  /** Optional application-owned navigation configuration. */
  readonly paths?: AuthPaths;
  /** Optional SDK-native login flow; UI otherwise navigates to paths.signIn. */
  signIn?(options?: AuthSignInOptions): Promise<void>;
  getSnapshot(): AuthSnapshot;
  subscribe(listener: () => void): () => void;
  signOut(): Promise<void>;
}
/** Nested, read-only message data supplied by the translation provider. */
export type TranslationCatalog = { readonly [key: string]: string | TranslationCatalog };
export interface TranslationService {
  translate: Translator;
  /** Current raw message group; undefined when unavailable. No vendor-specific types. */
  getCatalog?(namespace?: string): TranslationCatalog | undefined;
  subscribe(listener: () => void): () => void;
}

/** A person of an organization, as a package that knows no sign-in engine may read them. */
export type OrganizationPerson = {
  id: string;
  /** Empty when the person has none. */
  name: string;
  email?: string;
  image?: string | null;
  /** The person's roles in the organization. */
  roles?: readonly string[];
};
/**
 * Who the people of an organization are, for trusted server code. The app's sign-in provides it
 * (`@bitakit/better-auth`'s sign-in service does, another engine's adapter the same way); a package
 * asks it and never reads a sign-in table itself:
 *
 *     const members = await findService(services, organizationPeople)?.members(organizationId, ids);
 *
 * Never hand its answers to a request that may not see the organization's members.
 */
export interface OrganizationPeople {
  /**
   * The organization's members: those among `ids`, or all of them (the first 1,000) without
   * `ids`. Never someone outside the organization, and nothing for an empty `ids`.
   */
  members(organizationId: string, ids?: readonly string[]): Promise<OrganizationPerson[]>;
}

import { defineContract } from './service-key.js';
export const authService = defineContract('auth').of<AuthService>();
export const translationService = defineContract('i18n').of<TranslationService>();
// Two words on purpose: a one-word name would stop an app with a plugin folder of that name.
export const organizationPeople = defineContract('organizationPeople').of<OrganizationPeople>();

/** An organization's API key as the contract `organizationKeys` answers it: never its secret or its hash. */
export type OrganizationKey = {
  readonly id: string;
  readonly organizationId: string;
  /** The app's kind of key (`default`, `read`, …): its secrets start with the kind's prefix. */
  readonly kind: string;
  readonly name: string;
  /** The first characters of the secret, for display; null when none are kept. */
  readonly start: string | null;
  readonly enabled: boolean;
  /** The sign-in engine's own expiry; null for none. */
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
  /** What the app keeps with the key (parsed JSON); null for none or unreadable. */
  readonly metadata: unknown;
  /** The stored text of `metadata`: what `replaceMetadata` compares, so one write never overwrites another. */
  readonly metadataText: string | null;
  /** What the key may do: resources and their operations; null for none. */
  readonly permissions: Readonly<Record<string, readonly string[]>> | null;
};

/**
 * An organization's API keys, answered by the app's sign-in engine (with Better Auth:
 * `@bitakit/better-auth`'s sign-in service). Code that checks or lists keys asks this contract
 * and never imports the engine:
 *
 * ```ts
 * const key = await findService(services, organizationKeys)?.verify(secret);
 * ```
 *
 * Issuing a key stays the engine's own screen or API: only it knows how secrets are made.
 */
export interface OrganizationKeys {
  /**
   * The key behind a secret, found by its hash: one read, no write. null for an unknown secret, a
   * kind its prefix does not match, a disabled or expired key.
   */
  verify(secret: string, kind?: string): Promise<OrganizationKey | null>;
  /** One key of the organization; null for an unknown id or another organization's key. */
  get(organizationId: string, id: string): Promise<OrganizationKey | null>;
  /** Every key of the organization, newest first. */
  list(organizationId: string): Promise<OrganizationKey[]>;
  /**
   * Writes a key's name, switch and metadata only while its metadata is still `expected` (the
   * stored text): false when another write came first.
   */
  replaceMetadata(
    organizationId: string,
    id: string,
    expected: string | null,
    change: { name?: string; enabled?: boolean; metadata: unknown },
  ): Promise<boolean>;
}

/** Two words on purpose: a one-word name would stop an app with a plugin folder of that name. */
export const organizationKeys = defineContract('organizationKeys').of<OrganizationKeys>();
