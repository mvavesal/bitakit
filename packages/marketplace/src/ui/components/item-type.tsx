'use client';
import Download from 'reicon-react/icons/Download';
import Package from 'reicon-react/icons/Package';
import { Badge } from '@bitakit/ui/components';
import { installWays, type InstallWay } from '../../install-ways.js';

const icons = { build: Package, 'in-app': Download } satisfies Record<InstallWay, unknown>;

/** An item's type as a badge: Package (needs installation) or Download (installs while the app runs). */
export function ItemTypeBadge({ installWay }: { installWay: InstallWay }) {
  const Icon = icons[installWay];
  const type = installWays[installWay];
  return (
    <Badge variant="secondary" title={type.description}>
      <Icon aria-hidden="true" data-icon="inline-start" />
      {type.label}
    </Badge>
  );
}

/** The icon of an item's type, for places that name the type in words. */
export function ItemTypeIcon({
  installWay,
  className,
}: {
  installWay: InstallWay;
  className?: string;
}) {
  const Icon = icons[installWay];
  return <Icon aria-hidden="true" className={className} />;
}
