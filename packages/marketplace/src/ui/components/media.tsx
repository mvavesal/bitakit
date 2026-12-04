'use client';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@bitakit/ui/components';
import { apiPaths } from '../../api.js';
import type { ItemCard } from '../../catalog-views.js';

type Version = { readonly id: string; readonly version: string };

/**
 * The address of a file of one item version. Files live on the marketplace: `base` is its address
 * in an app (the `catalog.url` config) and `''` on the marketplace site itself.
 */
export const fileUrl = (base: string, item: Version, path: string) =>
  `${base.replace(/\/+$/, '')}${apiPaths.file(item.id, item.version, path)}`;

const iconSizes = {
  sm: 'size-10 rounded-xl text-base',
  lg: 'size-14 rounded-2xl text-2xl',
  /** The item page's head. */
  xl: 'size-20 rounded-3xl text-4xl sm:size-28 sm:text-5xl',
};

/** The item's icon, or its first letter on a tinted tile when the listing has none. Decorative. */
export function ItemIcon({
  item,
  base,
  size = 'sm',
}: {
  item: Pick<ItemCard, 'id' | 'version' | 'title' | 'media'>;
  base: string;
  size?: keyof typeof iconSizes;
}) {
  const frame = `${iconSizes[size]} flex shrink-0 items-center justify-center overflow-hidden`;
  if (item.media.icon)
    return (
      <span aria-hidden="true" className={`${frame} bg-muted`}>
        <img src={fileUrl(base, item, item.media.icon)} alt="" className="size-full object-cover" />
      </span>
    );
  return <Monogram text={item.title} className={frame} />;
}

/** The first letter of a name on a tinted tile: the icon of anything without one. Decorative. */
export function Monogram({
  text,
  className = `${iconSizes.sm} flex shrink-0 items-center justify-center`,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`${className} bg-primary/10 font-semibold text-primary`}>
      {text.trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
}

/**
 * A card's picture: the listing's cover (or first image), else a quiet tinted placeholder with the
 * item's first letter, so a list without pictures still reads as one grid. Decorative.
 */
export function ItemCover({
  item,
  base,
}: {
  item: Pick<ItemCard, 'id' | 'version' | 'title' | 'media'>;
  base: string;
}) {
  return (
    <div aria-hidden="true" className="aspect-[16/9] w-full overflow-hidden bg-muted">
      {item.media.cover ? (
        <img
          src={fileUrl(base, item, item.media.cover)}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover/item:scale-[1.02]"
        />
      ) : (
        <div className="flex size-full items-center justify-center bg-linear-to-br from-primary/15 via-muted to-muted">
          <span className="text-6xl font-semibold tracking-tight text-primary/25">
            {item.title.trim().charAt(0).toLocaleUpperCase()}
          </span>
        </div>
      )}
    </div>
  );
}

type Pictured = Version & {
  readonly title: string;
  readonly files: { readonly cover?: string; readonly images: readonly string[] };
};

/** A listing's pictures in order, cover first, each once. */
export const itemPictures = (item: Pictured) => [
  ...new Set([...(item.files.cover ? [item.files.cover] : []), ...item.files.images]),
];

/**
 * The listing's pictures, cover first, as a row that scrolls sideways like an app store's
 * screenshots: about two per row on wider screens, the next one peeking in at the edge. Arrow
 * keys and the arrows move it; nothing renders when it has none.
 */
export function Gallery({ item, base }: { item: Pictured; base: string }) {
  const pictures = itemPictures(item);
  if (!pictures.length) return null;
  const several = pictures.length > 1;
  return (
    <Carousel opts={{ align: 'start' }} aria-label="Pictures">
      <CarouselContent>
        {pictures.map((path, index) => (
          <CarouselItem key={path} className="basis-[85%] md:basis-[48%]">
            <div className="aspect-[16/10] overflow-hidden rounded-2xl bg-muted">
              <img
                src={fileUrl(base, item, path)}
                alt={
                  several ? `${item.title}, picture ${index + 1} of ${pictures.length}` : item.title
                }
                loading={index > 1 ? 'lazy' : undefined}
                className="size-full object-cover"
              />
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>
      {several && (
        <>
          <CarouselPrevious className="left-3" />
          <CarouselNext className="right-3" />
        </>
      )}
    </Carousel>
  );
}
