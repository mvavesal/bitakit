import { defineService } from '@bitakit/core/server';
import semver from 'semver';
import type {
  InstalledItem,
  InstallerContext,
  InstallState,
  MarketplaceInstallerDefinition,
} from '../../installer.js';
import type { Listing } from '@bitakit/marketplace-format';
import type { ItemCard } from '../../catalog-views.js';

/**
 * The installers the app's plugins contribute (`server/contributions/marketplace-installers/`), by
 * kind, and the install state they give each item. One installer per kind; a second one for the
 * same kind is refused when it registers.
 */
export default defineService(() => {
  const byKind = new Map<string, MarketplaceInstallerDefinition>();
  const unavailable = (card: Pick<ItemCard, 'kind' | 'product'>): InstallState => ({
    state: 'unavailable',
    reason:
      card.kind.installWay === 'build'
        ? "A package: add it to the app's code and build the app."
        : card.kind.installWay === 'create'
          ? 'A starter: a new app, created on your computer with one command.'
          : `This app cannot install ${card.kind.label.toLowerCase()} items.`,
  });
  const installedOf = async (kind: string, context: InstallerContext) => {
    const installer = byKind.get(kind);
    return new Map(
      ((await installer?.installed?.(context)) ?? []).map((item) => [item.id, item.version]),
    );
  };
  /** The cards with this app's install state; one `installed()` call per kind. */
  async function states(cards: readonly ItemCard[], context: InstallerContext) {
    const kinds = [...new Set(cards.map((card) => card.kind.id))];
    const installed = new Map(
      await Promise.all(
        kinds.map(async (kind) => [kind, await installedOf(kind, context)] as const),
      ),
    );
    return cards.map((card): ItemCard => {
      const installer = byKind.get(card.kind.id);
      if (!installer) return { ...card, install: unavailable(card) };
      const version = installed.get(card.kind.id)?.get(card.id);
      if (!version) return { ...card, install: { state: 'installable' } };
      const removable = installer.uninstall ? ({ removable: true } as const) : {};
      return {
        ...card,
        install:
          semver.valid(version) && semver.gt(card.version, version)
            ? { state: 'update', installed: version, ...removable }
            : {
                state: 'installed',
                ...(version !== card.version ? { installed: version } : {}),
                ...removable,
              },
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
    /**
     * The item with this id this organization has, with the installer that reports it; only
     * installers that can uninstall are asked. Undefined when none has it.
     */
    async installedItem(
      id: string,
      context: InstallerContext,
    ): Promise<{ installer: MarketplaceInstallerDefinition; item: InstalledItem } | undefined> {
      for (const installer of byKind.values()) {
        if (!installer.uninstall || !installer.installed) continue;
        const item = (await installer.installed(context)).find((entry) => entry.id === id);
        if (item) return { installer, item };
      }
      return undefined;
    },
    states,
    /** One listing's state, with the installer's own check when it is not installed yet. */
    async state(
      card: ItemCard,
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
