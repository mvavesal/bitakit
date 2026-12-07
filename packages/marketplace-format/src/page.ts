import { z } from 'zod';
import { httpsUrl, itemId, relativePath } from './ids.js';

/** A video file next to the record: MP4 only, since H.264 MP4 plays in every browser. */
const videoPath = relativePath.refine(
  (value) => value.toLowerCase().endsWith('.mp4'),
  'Use an MP4 video (.mp4).',
);

/**
 * What an item's page says and shows. A page record (`pageSchema`) and a listing
 * (`listingSchema`) share these fields: a listing carries them as the page its version came with.
 */
export const pageFields = {
  title: z.string().min(1),
  summary: z.string().min(1),
  icon: relativePath.optional(),
  cover: relativePath.optional(),
  images: z.array(relativePath).default([]),
  /**
   * Up to three MP4 videos, shown before the pictures; `poster` is the picture shown until one
   * plays (its first frame otherwise). The marketplace limits each file's size.
   */
  videos: z
    .array(z.strictObject({ path: videoPath, poster: relativePath.optional() }))
    .max(3, 'Show at most 3 videos.')
    .default([]),
  readme: relativePath.optional(),
  /** Where its documentation lives; the item page links to it. */
  docs: httpsUrl.optional(),
};

/**
 * An item's page (`bitakit.page@1`): its title, summary, text, pictures, videos and documentation
 * link. Its publisher changes it without a new version; the versions' facts stay sealed. A
 * marketplace shows an item's page in place of the page fields of its versions, and the newest
 * version's page fields for an item without one.
 */
export const pageSchema = z.strictObject({
  format: z.literal('bitakit.page@1'),
  id: itemId,
  ...pageFields,
});
export type Page = z.output<typeof pageSchema>;
/** The page fields alone, as a listing and a page record both have them. */
export type PageContent = Omit<Page, 'format' | 'id'>;

/** The page a version came with: its listing's page fields as a page record. */
export function listingPage(listing: PageContent & { readonly id: string }): Page {
  return {
    format: 'bitakit.page@1',
    id: listing.id,
    title: listing.title,
    summary: listing.summary,
    ...(listing.icon ? { icon: listing.icon } : {}),
    ...(listing.cover ? { cover: listing.cover } : {}),
    images: listing.images,
    videos: listing.videos,
    ...(listing.readme ? { readme: listing.readme } : {}),
    ...(listing.docs ? { docs: listing.docs } : {}),
  };
}

/** The files a page names (README, pictures, videos and their posters), each once. */
export function pageFiles(page: PageContent): string[] {
  return [
    ...new Set(
      [
        page.readme,
        page.icon,
        page.cover,
        ...page.images,
        ...page.videos.flatMap((video) => [video.path, video.poster]),
      ].filter((file): file is string => typeof file === 'string'),
    ),
  ];
}
