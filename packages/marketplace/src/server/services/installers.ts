import { defineService } from '@bitakit/core/server';
import semver from 'semver';
import type {
  InstallerContext,
  InstallState,
  MarketplaceInstallerDefinition,
} from '../../installer.js';
import type { Listing } from '../../listing.js';
import type { ProductCard } from '../../catalog-views.js';

/**
 * The installers the app's plugins contribute (`server/contributions/marketplace-installers/`), by
 * kind, and the install state they give each product. One installer per kind; a second one for the
 * same kind is refused when it registers.
 */
export default defineService(() => {
  const byKind = new Map<string, MarketplaceInstallerDefinition>();
  const unavailable = (card: Pick<ProductCard, 'kind' | 'app'>): InstallState => ({
    state: 'unavailable',
    reason:
      card.kind.installWay === 'build'
        ? 'This is code: add it to the app and build it.'
        : `This app cannot install ${card.kind.label.toLowerCase()} products.`,
  });
  const installedOf = async (kind: string, context: InstallerContext) => {
    const installer = byKind.get(kind);
    return new Map(
      ((await installer?.installed?.(context)) ?? []).map((product) => [
        product.id,
        product.version,
      ]),
    );
  };
  /** The cards with this app's install state; one `installed()` call per kind. */
  async function states(cards: readonly ProductCard[], context: InstallerContext) {
    const kinds = [...new Set(cards.map((card) => card.kind.id))];
    const installed = new Map(
      await Promise.all(
        kinds.map(async (kind) => [kind, await installedOf(kind, context)] as const),
      ),
    );
    return cards.map((card): ProductCard => {
      if (!byKind.has(card.kind.id)) return { ...card, install: unavailable(card) };
      const version = installed.get(card.kind.id)?.get(card.id);
      if (!version) return { ...card, install: { state: 'installable' } };
      return {
        ...card,
        install:
          semver.valid(version) && semver.gt(card.version, version)
            ? { state: 'update', installed: version }
            : { state: 'installed' },
      };
    });
  }
  return {
    /** Adds the contributed installers; the cleanup removes them again. */
    register(values: readonly MarketplaceInstallerDefinition[]) {
      for (const value of values)
        if (byKind.has(value.kind))
          throw new Error(`Two marketplace installers for the kind "${value.kind}".`);
      for (const value of values) byKind.set(value.kind, value);
      return () => {
        for (const value of values) if (byKind.get(value.kind) === value) byKind.delete(value.kind);
      };
    },
    of: (kind: string) => byKind.get(kind),
    states,
    /** One listing's state, with the installer's own check when it is not installed yet. */
    async state(
      card: ProductCard,
      listing: Listing,
      context: InstallerContext,
    ): Promise<InstallState> {
      const [withState] = await states([card], context);
      const state = withState!.install!;
      if (state.state !== 'installable') return state;
      return (await byKind.get(card.kind.id)?.check?.(listing, context)) ?? state;
    },
  };
});
