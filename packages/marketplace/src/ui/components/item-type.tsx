'use client';
import Flash from 'reicon-react/icons/Flash';
import Package from 'reicon-react/icons/Package';
import Rocket from 'reicon-react/icons/Rocket';
import { Badge } from '@bitakit/ui/components';
import { installWays, type InstallWay } from '@bitakit/marketplace-format';
import { chipTones } from './chip-tones.js';

const icons = {
  build: Package,
  'in-app': Flash,
  create: Rocket,
} satisfies Record<InstallWay, unknown>;

/**
 * An item's type as a badge: Package (needs installation) in sky, Instant (installs while the app
 * runs) in amber, or Starter (a complete app to create) in the plain secondary tone.
 */
export function ItemTypeBadge({ installWay }: { installWay: InstallWay }) {
  const Icon = icons[installWay];
  const type = installWays[installWay];
  return (
    <Badge
      variant={installWay === 'in-app' ? 'warning' : 'secondary'}
      className={installWay === 'build' ? chipTones.sky : undefined}
      title={type.description}
    >
      <Icon aria-hidden="true" data-icon="inline-start" />
      {type.label}
    </Badge>
  );
}

/** The icon of an item's type, for places that name the type in words. */
export function ItemTypeIcon({
  installWay,
  className,
  'data-icon': dataIcon,
}: {
  installWay: InstallWay;
  className?: string;
  /** `inline-start` inside a `Button`, which then pads for it. */
  'data-icon'?: string;
}) {
  const Icon = icons[installWay];
  return <Icon aria-hidden="true" className={className} data-icon={dataIcon} />;
}
