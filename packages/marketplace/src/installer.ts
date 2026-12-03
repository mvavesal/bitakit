// How an app installs marketplace products. The plugin that owns a format adds one file,
// `server/contributions/marketplace-installers/<name>.ts`, exporting `defineMarketplaceInstaller`;
// the marketplace plugin finds it by the product's kind and never reads the format itself.
import { expandContributions, type DiscoveredFile } from '@bitakit/core';
import type { ApplicationInfo, OrganizationContext, ServerServices } from '@bitakit/core/server';
import type { Listing } from './listing.js';

/** Whether this app can install a product, as its page and cards show it. */
export type InstallState =
  | { readonly state: 'installable' }
  | { readonly state: 'installed' }
  | { readonly state: 'update'; readonly installed: string }
  /** Something must be there first, such as a plugin or a mail sender. */
  | { readonly state: 'needs'; readonly reasons: readonly string[] }
  /** Not here at all: no installer for its kind, or it needs a build. */
  | { readonly state: 'unavailable'; readonly reason: string };

/** A product this app has, with the marketplace version it came from. */
export type InstalledProduct = { readonly id: string; readonly version: string };

/** What an installer receives: the person's organization context and the app's server side. */
export type InstallerContext = {
  readonly ctx: OrganizationContext;
  readonly services: ServerServices;
  readonly application: ApplicationInfo;
};

export type MarketplaceInstaller = {
  /** The kind it installs, such as `knightcms.template`; one installer per kind. */
  readonly kind: string;
  /** The products from the marketplace this organization has: drives "installed" and "update". */
  installed?(
    context: InstallerContext,
  ): readonly InstalledProduct[] | Promise<readonly InstalledProduct[]>;
  /**
   * Whether the listing can be installed here, when it is not installed yet. Leave it out for
   * "installable"; answer `needs` with reasons, or `unavailable`.
   */
  check?(
    listing: Listing,
    context: InstallerContext,
  ): InstallState | undefined | Promise<InstallState | undefined>;
  /**
   * Installs the listing. `file` holds the artifact's bytes, already checked against the listing's
   * sha256. Check the person's permission here: the marketplace only requires a member of the
   * organization. Throw an `OperationError` to refuse with a message.
   */
  install(
    product: { readonly listing: Listing; readonly file?: Uint8Array },
    context: InstallerContext,
  ): InstallResult | Promise<InstallResult>;
};

/** Where to go after installing and what to tell the person. */
export type InstallResult = { readonly href?: string; readonly message?: string } | void;

export type MarketplaceInstallerDefinition = MarketplaceInstaller & {
  readonly type: 'marketplace.installer';
};

/** One installer in its own file under `server/contributions/marketplace-installers/`. */
export function defineMarketplaceInstaller(
  installer: MarketplaceInstaller,
): MarketplaceInstallerDefinition {
  if (!installer || typeof installer.kind !== 'string' || typeof installer.install !== 'function')
    throw new Error('defineMarketplaceInstaller needs a kind and an install function.');
  return Object.freeze({ ...installer, type: 'marketplace.installer' as const });
}

/** The contribution kind's normalizer (see `discovery.mjs`): the installers in discovered files. */
export function discoverInstallers(
  files: readonly DiscoveredFile[],
): MarketplaceInstallerDefinition[] {
  return expandContributions(
    files,
    (value) => !!value && typeof value === 'object' && value.type === 'marketplace.installer',
  ).map(({ value }) => value as MarketplaceInstallerDefinition);
}

declare module '@bitakit/core' {
  interface ContributionMap {
    'marketplace.installers': MarketplaceInstallerDefinition;
  }
}
