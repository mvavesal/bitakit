'use client';
import type { ReactNode } from 'react';
import Shop5 from 'reicon-react/icons/Shop5';
import Star from 'reicon-react/icons/Star';
import { HostLink as Link } from './link.js';
import { EmptyItems } from './empty-items.js';
import {
  Badge,
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@bitakit/ui/components';
import { installWays } from '@bitakit/marketplace-format';
import type { ItemCard as ItemCardData } from '../../catalog-views.js';
import { InstallBadge, shownInstall } from './install-badge.js';
import { chipTones } from './chip-tones.js';
import { ItemTypeBadge } from './item-type.js';
import { TrustBadge } from './trust-badge.js';
import { ItemCover, ItemIcon } from './media.js';

/**
 * One item in a list: its picture, icon, name, type (Package or Instant), kind and what it is
 * for, and an Official badge when the marketplace vouches for its publisher (community items stay
 * unmarked). A featured item carries a violet Featured mark with a star on its picture. The whole
 * card is the link. `filesBase` is where its pictures live (see `fileUrl`).
 */
export function ItemCard({
  item,
  href,
  filesBase = '',
}: {
  item: ItemCardData;
  href: string;
  filesBase?: string;
}) {
  const product =
    item.product.id !== '*'
      ? item.product.name
      : item.kind.installWay === 'create'
        ? 'Standalone app'
        : 'Every BitaKit app';
  return (
    <Card
      size="sm"
      className={`group/item relative ${item.media.cover ? 'pt-0' : ''} transition-shadow hover:shadow-md has-focus-visible:ring-(length:--focus-ring-width) has-focus-visible:ring-ring/50`}
    >
      {item.media.cover && (
        <div className="relative">
          <ItemCover item={item} base={filesBase} />
          {item.featured && (
            <Badge
              variant="secondary"
              className={`absolute top-3 right-3 shadow-xs ${chipTones.violet}`}
            >
              <Star aria-hidden="true" data-icon="inline-start" />
              Featured
            </Badge>
          )}
        </div>
      )}
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-3">
          <ItemIcon item={item} base={filesBase} />
          <Link
            href={href}
            aria-label={`${item.title} · ${product} · ${installWays[item.kind.installWay].label} · ${item.publisher}`}
            className="truncate outline-none after:absolute after:inset-0"
          >
            {item.title}
          </Link>
        </CardTitle>
        <CardAction>
          <ItemTypeBadge installWay={item.kind.installWay} />
        </CardAction>
        <CardDescription className="col-span-full line-clamp-2">{item.summary}</CardDescription>
        {item.matchSource === 'readme' && (
          <CardDescription className="col-span-full">Mentioned in the README</CardDescription>
        )}
        {!!item.skills?.length && (
          <CardDescription className="col-span-full break-words">
            Agent skills · {item.skills.map((skill) => skill.name).join(', ')}
          </CardDescription>
        )}
        {!item.media.cover && item.featured && (
          <Badge variant="secondary">
            <Star aria-hidden="true" data-icon="inline-start" />
            Featured
          </Badge>
        )}
      </CardHeader>
      <CardFooter className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {[item.kind.label, product, ...item.categories.map((category) => category.label)].join(
            ' · ',
          )}
        </span>
        {item.trust === 'official' && <TrustBadge trust="official" />}
        <InstallBadge state={shownInstall(item)} />
      </CardFooter>
    </Card>
  );
}

/**
 * A grid of item cards, or an empty state when there are none: `empty` is its title (with the
 * marketplace icon) or a whole empty state of the caller's (`EmptyItems`). Each card links to
 * `<basePath>/<publisher>/<slug>` (`basePath` `''` on the marketplace site, `/marketplace` in an
 * app); `filesBase` is where their pictures live (`''` on the site, its address in an app).
 */
export function ItemGrid({
  items,
  empty,
  basePath = '',
  filesBase = '',
}: {
  items: readonly ItemCardData[];
  empty: ReactNode;
  basePath?: string;
  filesBase?: string;
}) {
  if (!items.length)
    return typeof empty === 'string' ? (
      <EmptyItems icon={<Shop5 aria-hidden="true" />} title={empty} />
    ) : (
      <>{empty}</>
    );
  return (
    // Columns follow the grid's own width, so it fits beside a filter column or the full page.
    <div className="@container">
      <div className="grid gap-5 @lg:grid-cols-2 @4xl:grid-cols-3">
        {items.map((item) => (
          <ItemCard
            key={item.id}
            item={item}
            href={`${basePath}/${item.id}`}
            filesBase={filesBase}
          />
        ))}
      </div>
    </div>
  );
}
