'use client';
import type { ReactNode } from 'react';
import { Card } from './card.js';
import { Skeleton } from './skeleton.js';

/** One figure: a quiet label, its icon and the number; `null` while it loads. */
export type StatTile = {
  label: string;
  value: number | null;
  icon: ReactNode;
  tone?: 'default' | 'warning';
};

/** Large figures shortly ("2.1M"), the rest in full; the full number stays on hover. */
const short = (value: number, locale?: string) =>
  Math.abs(value) >= 100_000
    ? new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
    : value.toLocaleString(locale);

/**
 * A row of figures as tiles. The columns follow the space the tiles get (a page beside a docked
 * panel), not the window: one, two or four.
 */
export function StatTiles({
  label,
  tiles,
  locale,
}: {
  /** Names the group for screen readers. */
  label: string;
  tiles: readonly StatTile[];
  locale?: string;
}) {
  return (
    <div className="@container">
      <dl
        aria-label={label}
        data-slot="stat-tiles"
        className="grid grid-cols-2 gap-3 @max-xs:grid-cols-1 @3xl:grid-cols-4 @3xl:gap-4"
      >
        {tiles.map((tile) => (
          <Card
            key={tile.label}
            size="sm"
            className="relative min-w-0 justify-center gap-0.5 pr-4 pl-[4.25rem]"
          >
            <dt className="truncate text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={`absolute top-1/2 left-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg [&_svg]:size-5 ${tile.tone === 'warning' ? 'bg-warning text-warning-foreground' : 'bg-primary/10 text-primary'}`}
              >
                {tile.icon}
              </span>
              {tile.label}
            </dt>
            <dd
              className="truncate text-xl font-semibold tabular-nums"
              title={tile.value === null ? undefined : tile.value.toLocaleString(locale)}
            >
              {tile.value === null ? (
                <Skeleton className="mt-1 h-5 w-10" />
              ) : (
                short(tile.value, locale)
              )}
            </dd>
          </Card>
        ))}
      </dl>
    </div>
  );
}
