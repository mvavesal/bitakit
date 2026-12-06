'use client';
import { isBasePath, normalizePath, sectionHref } from '../paths.js';
import { useSettingsLocation } from './location.js';
import { SettingsSectionPage } from './settings-section-page.js';
import { useMessages } from './use-messages.js';
import { useSectionVisibility } from './use-settings-sections.js';

export type SettingsPageProps = {
  basePath?: string;
  /** The current path; the router's pathname when omitted. */
  pathname?: string;
  /** Shown for a path that names no settings page. */
  unavailable?: string;
};

/**
 * The settings page at `pathname`: the section whose `${basePath}/${path}` matches it. A section
 * its `visible` rule hides reads as unavailable; while a rule has no answer yet (before App
 * Preferences starts, while it restarts), its page and the base path render nothing instead.
 */
export function SettingsPage({ basePath, pathname, unavailable }: SettingsPageProps) {
  const location = useSettingsLocation({ basePath, pathname });
  const messages = useMessages();
  const { sections, pending } = useSectionVisibility();
  const current = location.pathname === undefined ? undefined : normalizePath(location.pathname);
  const at = (entry: (typeof sections)[number]) =>
    sectionHref(location.basePath, entry) === current;
  const section = sections.find(at);
  if (
    !section &&
    pending.length &&
    (pending.some(at) || (current !== undefined && isBasePath(current, location.basePath)))
  )
    return null;
  if (!section)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {unavailable ?? messages('unavailable')}
      </p>
    );
  return <SettingsSectionPage key={section.id} section={section} />;
}
