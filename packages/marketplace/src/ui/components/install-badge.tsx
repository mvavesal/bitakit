'use client';
import TickCircle from 'reicon-react/icons/TickCircle';
import { Badge } from '@bitakit/ui/components';
import type { ItemCard } from '../../catalog-views.js';
import type { InstallState } from '../../installer.js';
import { chipTones } from './chip-tones.js';

const labels: Record<InstallState['state'], string | undefined> = {
  installable: undefined,
  installed: 'Installed',
  update: 'Update available',
  needs: 'Needs setup',
  unavailable: 'Not available here',
};

/**
 * The install state worth showing for an item. An app never installs a package while it runs, and
 * the item's type already says it needs a build, so a package's `unavailable` shows nothing. The
 * same holds for a starter, which is a new app and never part of this one.
 */
export function shownInstall(item: Pick<ItemCard, 'kind' | 'install'>): InstallState | undefined {
  return item.kind.installWay !== 'in-app' && item.install?.state === 'unavailable'
    ? undefined
    : item.install;
}

/**
 * The app's install state of an item, when there is something to say: Installed in green with a
 * tick, an update in the app's colour, missing setup in rose (amber is the Instant chip's).
 */
export function InstallBadge({ state }: { state?: InstallState }) {
  const label = state && labels[state.state];
  if (!label) return null;
  if (state.state === 'installed')
    return (
      <Badge variant="success">
        <TickCircle aria-hidden="true" data-icon="inline-start" />
        {label}
      </Badge>
    );
  if (state.state === 'needs')
    return (
      <Badge variant="secondary" className={chipTones.rose}>
        {label}
      </Badge>
    );
  return <Badge variant={state.state === 'update' ? 'default' : 'outline'}>{label}</Badge>;
}
