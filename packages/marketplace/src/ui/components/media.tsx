'use client';
import { useEffect, useState } from 'react';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@bitakit/ui/components';
import { apiPaths } from '../../api.js';
import type { ProductCard } from '../../catalog-views.js';

type Version = { readonly id: string; readonly version: string };

/**
 * The address of a file of one product version. Files live on the marketplace: `base` is its address
 * in an app (the `catalog.url` config) and `''` on the marketplace site itself.
 */
export const fileUrl = (base: string, product: Version, path: string) =>
  `${base.replace(/\/+$/, '')}${apiPaths.file(product.id, product.version, path)}`;

const iconSizes = {
  sm: 'size-10 rounded-xl text-base',
  lg: 'size-14 rounded-2xl text-2xl',
};

/** The product's icon, or its first letter on a tinted tile when the listing has none. Decorative. */
export function ProductIcon({
  product,
  base,
  size = 'sm',
}: {
  product: Pick<ProductCard, 'id' | 'version' | 'title' | 'media'>;
  base: string;
  size?: keyof typeof iconSizes;
}) {
  const frame = `${iconSizes[size]} flex shrink-0 items-center justify-center overflow-hidden`;
  if (product.media.icon)
    return (
      <span aria-hidden="true" className={`${frame} bg-muted`}>
        <img
          src={fileUrl(base, product, product.media.icon)}
          alt=""
          className="size-full object-cover"
        />
      </span>
    );
  return <Monogram text={product.title} className={frame} />;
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
 * product's first letter, so a list without pictures still reads as one grid. Decorative.
 */
export function ProductCover({
  product,
  base,
}: {
  product: Pick<ProductCard, 'id' | 'version' | 'title' | 'media'>;
  base: string;
}) {
  return (
    <div aria-hidden="true" className="aspect-[16/9] w-full overflow-hidden bg-muted">
      {product.media.cover ? (
        <img
          src={fileUrl(base, product, product.media.cover)}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover/product:scale-[1.02]"
        />
      ) : (
        <div className="flex size-full items-center justify-center bg-linear-to-br from-primary/15 via-muted to-muted">
          <span className="text-6xl font-semibold tracking-tight text-primary/25">
            {product.title.trim().charAt(0).toLocaleUpperCase()}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * The listing's pictures, cover first, as a carousel with thumbnails; nothing when it has none.
 * Arrow keys, the arrows on the picture and the thumbnails move it.
 */
export function Gallery({
  product,
  base,
}: {
  product: Version & {
    readonly title: string;
    readonly files: { readonly cover?: string; readonly images: readonly string[] };
  };
  base: string;
}) {
  const pictures = [
    ...new Set([...(product.files.cover ? [product.files.cover] : []), ...product.files.images]),
  ];
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    if (!api) return;
    const select = () => setCurrent(api.selectedScrollSnap());
    select();
    api.on('select', select);
    return () => {
      api.off('select', select);
    };
  }, [api]);
  if (!pictures.length) return null;
  const several = pictures.length > 1;
  return (
    <section aria-label="Pictures" className="flex flex-col gap-3">
      <Carousel setApi={setApi}>
        <CarouselContent>
          {pictures.map((path, index) => (
            <CarouselItem key={path}>
              <div className="aspect-[16/9] overflow-hidden rounded-2xl bg-muted">
                <img
                  src={fileUrl(base, product, path)}
                  alt={
                    several
                      ? `${product.title}, picture ${index + 1} of ${pictures.length}`
                      : product.title
                  }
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
      {several && (
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
          {pictures.map((path, index) => (
            <button
              key={path}
              type="button"
              aria-label={`Show picture ${index + 1}`}
              aria-pressed={index === current}
              onClick={() => api?.scrollTo(index)}
              className={`aspect-[16/9] overflow-hidden rounded-lg bg-muted outline-none transition-opacity focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 ${
                index === current ? 'ring-2 ring-primary' : 'opacity-60 hover:opacity-100'
              }`}
            >
              <img
                src={fileUrl(base, product, path)}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
