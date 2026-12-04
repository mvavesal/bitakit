'use client';
import { HostLink as Link } from './link.js';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@bitakit/ui/components';
import type { ItemCard } from '../../catalog-views.js';
import { ItemTypeBadge } from './item-type.js';
import { fileUrl } from './media.js';

/**
 * The marketplace's featured items as large banners in a sideways row, like an app store's front
 * page: the cover, and over its darkened lower part the kind, title, summary and type (under the
 * cover while the row is narrow, where a cover is too small to carry text). Each banner links to
 * `<basePath>/<publisher>/<slug>`; `filesBase` is where the covers live. Nothing renders without
 * featured items. Over a cover the text sits on a fixed dark shade, so it reads on any picture in
 * either theme.
 */
export function FeaturedItems({
  items,
  basePath = '',
  filesBase = '',
}: {
  items: readonly ItemCard[];
  basePath?: string;
  filesBase?: string;
}) {
  if (!items.length) return null;
  const several = items.length > 1;
  return (
    <section aria-label="Featured" className="@container">
      <Carousel opts={{ align: 'start' }}>
        <CarouselContent>
          {items.map((item) => (
            <CarouselItem key={item.id} className={several ? 'basis-full md:basis-[75%]' : ''}>
              <Link
                href={`${basePath}/${item.id}`}
                className="group/banner relative flex flex-col overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
              >
                <div className="aspect-[16/9] overflow-hidden @xl:aspect-[5/2] @4xl:aspect-[3/1]">
                  {item.media.cover ? (
                    <img
                      src={fileUrl(filesBase, item, item.media.cover)}
                      alt=""
                      className="size-full object-cover transition-transform duration-300 group-hover/banner:scale-[1.02]"
                    />
                  ) : (
                    <div className="size-full bg-linear-to-br from-primary/25 via-muted to-muted" />
                  )}
                </div>
                <div className="absolute inset-0 hidden bg-linear-to-t from-black/80 via-black/30 to-transparent @4xl:block" />
                <div className="flex items-end justify-between gap-4 p-4 @4xl:absolute @4xl:inset-x-0 @4xl:bottom-0 @4xl:p-6">
                  <div className="flex min-w-0 flex-col gap-1 @4xl:text-white">
                    <span className="text-xs font-medium tracking-wide uppercase opacity-70 @4xl:opacity-80">
                      Featured · {item.kind.label}
                    </span>
                    <span className="text-xl font-semibold tracking-tight @4xl:text-2xl">
                      {item.title}
                    </span>
                    <span className="line-clamp-2 max-w-xl text-sm opacity-70 @4xl:line-clamp-1 @4xl:opacity-80">
                      {item.summary}
                    </span>
                  </div>
                  <span className="hidden shrink-0 @4xl:block">
                    <ItemTypeBadge installWay={item.kind.installWay} />
                  </span>
                </div>
              </Link>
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
    </section>
  );
}
