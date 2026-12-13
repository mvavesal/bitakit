'use client';
import { useEffect, useRef, useState } from 'react';
import Play from 'reicon-react/icons/Play';
import {
  Badge,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@bitakit/ui/components';
import { apiPaths } from '../../api.js';
import type { ItemCard } from '../../catalog-views.js';
import { carouselRoom } from './carousel-room.js';
import { CoverPlaceholder } from './cover-placeholder.js';
import { PictureViewer } from './picture-viewer.js';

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
 * A card's picture: the listing's cover (or first image), else the generic placeholder
 * (`CoverPlaceholder`), so a list without pictures still reads as one grid. Decorative.
 */
export function ItemCover({
  item,
  base,
}: {
  item: Pick<ItemCard, 'id' | 'version' | 'title' | 'media'>;
  base: string;
}) {
  return (
    <div aria-hidden="true" className="aspect-[2/1] w-full overflow-hidden bg-muted">
      {item.media.cover ? (
        <img
          src={fileUrl(base, item, item.media.cover)}
          alt=""
          loading="lazy"
          className="size-full object-contain"
        />
      ) : (
        <CoverPlaceholder />
      )}
    </div>
  );
}

type Pictured = Version & {
  readonly title: string;
  readonly files: {
    readonly cover?: string;
    readonly images: readonly string[];
    /** Missing in answers of a marketplace older than videos. */
    readonly videos?: readonly { readonly path: string; readonly poster?: string }[];
  };
};

/** Show actual screenshots first. A promotional cover is only a fallback. */
export const itemPictures = (item: Pictured) => [
  ...new Set([
    ...(item.files.cover &&
    (!item.files.images.length || item.files.cover.startsWith('screenshots/'))
      ? [item.files.cover]
      : []),
    ...item.files.images,
  ]),
];

/** A listing's videos in order; none from a marketplace older than videos. */
export const itemVideos = (item: Pictured) => item.files.videos ?? [];

/**
 * The listing's videos, then its pictures, as a row that scrolls sideways like an
 * app store's previews: about two per row on wider screens, the next one peeking in at the edge.
 * Each picture shows whole in its tile (a tall phone picture on the tile's muted ground).
 * A video shows its poster (or first frame) with a play button and plays in place; a picture opens
 * at the size of the screen (`PictureViewer`), where the others are an arrow away. Arrow keys and
 * the arrows move the row; dragging on a playing video seeks instead. Nothing renders when the
 * listing has neither.
 */
export function Gallery({ item, base }: { item: Pictured; base: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const pictures = itemPictures(item);
  const videos = itemVideos(item);
  const several = videos.length + pictures.length > 1;
  if (!videos.length && !pictures.length) return null;
  const slide = `basis-[85%] md:basis-[48%] ${carouselRoom.item}`;
  const alt = (index: number) =>
    pictures.length > 1 ? `${item.title}, picture ${index + 1} of ${pictures.length}` : item.title;
  return (
    <>
      <Carousel
        opts={{
          align: 'start',
          watchDrag: (_, event) =>
            !(event.target instanceof Element && event.target.closest('video[controls]')),
        }}
        aria-label="Videos and pictures"
        className={carouselRoom.root}
      >
        <CarouselContent className={carouselRoom.content}>
          {videos.map((video, index) => (
            <CarouselItem key={video.path} className={slide}>
              <VideoTile
                src={fileUrl(base, item, video.path)}
                poster={video.poster ? fileUrl(base, item, video.poster) : undefined}
                label={
                  videos.length > 1
                    ? `${item.title}, video ${index + 1} of ${videos.length}`
                    : `${item.title}, video`
                }
              />
            </CarouselItem>
          ))}
          {pictures.map((path, index) => (
            <CarouselItem key={path} className={slide}>
              {/* The picture is the button: it opens the picture at the size of the screen. */}
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${alt(index)}: show at full size`}
                onClick={() => setViewing(index)}
                className="block aspect-[16/10] w-full cursor-zoom-in overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
              >
                {/* Whole, never cropped: a phone's tall picture sits on the tile's muted ground. */}
                <img
                  src={fileUrl(base, item, path)}
                  alt={alt(index)}
                  loading={index > 1 ? 'lazy' : undefined}
                  className="size-full object-contain"
                />
              </button>
            </CarouselItem>
          ))}
        </CarouselContent>
        {several && (
          <>
            <CarouselPrevious className={carouselRoom.previous} />
            <CarouselNext className={carouselRoom.next} />
          </>
        )}
      </Carousel>
      <PictureViewer
        title={item.title}
        pictures={pictures.map((path, index) => ({
          src: fileUrl(base, item, path),
          alt: alt(index),
        }))}
        index={viewing}
        onClose={() => setViewing(null)}
      />
    </>
  );
}

/** A length in seconds as `m:ss`. */
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * One video of the row: its poster under a frosted play button and a "Video · m:ss" badge; once
 * started, the browser's own controls. It loads only its metadata until played and pauses when
 * scrolled mostly out of view. Over a picture the button and badge use a fixed dark glass, so they
 * read on any poster in either theme.
 */
function VideoTile({ src, poster, label }: { src: string; poster?: string; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [length, setLength] = useState<number>();
  // The metadata of a server-rendered video may be there before React listens for it.
  useEffect(() => {
    const duration = video.current?.duration;
    if (duration !== undefined && Number.isFinite(duration)) setLength(duration);
  }, []);
  useEffect(() => {
    const element = video.current;
    if (!element || !started) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && entry.intersectionRatio < 0.5) element.pause();
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [started]);
  return (
    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-muted">
      <video
        ref={video}
        src={src}
        poster={poster}
        preload="metadata"
        playsInline
        controls={started}
        aria-label={label}
        onLoadedMetadata={(event) => {
          const { duration } = event.currentTarget;
          if (Number.isFinite(duration)) setLength(duration);
        }}
        onPlay={() => setStarted(true)}
        className={started ? 'size-full bg-black object-contain' : 'size-full object-cover'}
      />
      {!started && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/10">
          <button
            type="button"
            aria-label={`Play ${label}`}
            onClick={() => {
              setStarted(true);
              void video.current?.play().catch(() => undefined);
            }}
            className="flex size-16 items-center justify-center rounded-full border border-white/30 bg-black/30 text-white shadow-lg backdrop-blur-xl backdrop-saturate-150 transition-colors outline-none hover:bg-black/40 focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
          >
            <Play aria-hidden="true" className="size-7 translate-x-0.5" />
          </button>
          <Badge className="absolute bottom-3 left-3 border-white/30 bg-black/30 text-white backdrop-blur-md">
            Video{length ? ` · ${clock(length)}` : ''}
          </Badge>
        </div>
      )}
    </div>
  );
}
