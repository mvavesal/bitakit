'use client';
import { useMemo } from 'react';
import { useBitaKitReady, useSettingsCatalog, type SettingsCatalogSection } from '@bitakit/ui';
import { useActions } from '@bitakit/ui/actions';
import { visibleSections } from '../catalog.js';
import { pluginId } from '../id.js';

export type SectionVisibility = {
  /** The sections this person sees, in catalog order. */
  readonly sections: readonly SettingsCatalogSection[];
  /**
   * Sections whose `visible` rule has no answer yet: App Preferences has not started (the server
   * render, the first frames) or is restarting, so their navigation Action does not exist.
   */
  readonly pending: readonly SettingsCatalogSection[];
  /** `sections` and `pending` together, in catalog order. */
  readonly candidates: readonly SettingsCatalogSection[];
};

/**
 * Which sections a settings UI shows. A section needs fields or a page (`visibleSections`) and
 * its `visible` rule's consent: a boolean decides at once; a function is answered by the
 * section's navigation Action (`settings.section.<id>`), so the pages, the navigation and Quick
 * Search agree. Without that Action the section is pending while App Preferences is not ready,
 * and hidden once it is.
 */
export function useSectionVisibility(): SectionVisibility {
  const catalog = useSettingsCatalog();
  const actions = useActions();
  const ready = useBitaKitReady(pluginId);
  return useMemo(() => {
    const sections: SettingsCatalogSection[] = [];
    const pending: SettingsCatalogSection[] = [];
    const candidates: SettingsCatalogSection[] = [];
    for (const section of visibleSections(catalog)) {
      let shown: boolean | 'pending';
      if (typeof section.visible !== 'function') shown = section.visible !== false;
      else {
        const action = actions[`settings.section.${section.id}`];
        shown = action ? action.visible === true : ready ? false : 'pending';
      }
      if (shown === 'pending') pending.push(section);
      else if (shown) sections.push(section);
      if (shown) candidates.push(section);
    }
    return { sections, pending, candidates };
  }, [catalog, actions, ready]);
}

/** The settings sections this person sees (see `useSectionVisibility`). */
export function useSettingsSections(): readonly SettingsCatalogSection[] {
  return useSectionVisibility().sections;
}
