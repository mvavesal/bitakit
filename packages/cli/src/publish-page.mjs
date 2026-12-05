import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

// An item's page (`bitakit.page@1`, the record `@bitakit/marketplace` defines): what its item
// page says and shows, which a publisher changes without a new version. `bitakit publish` reads
// it from the same folder as a listing; the marketplace checks it with the format's own schema.

export const pageFormat = 'bitakit.page@1';
/** Where a page change is handed in from: `--page folder` keeps the folder's, `site` the website's. */
export const pageChoices = ['folder', 'site'];

/** The page a listing came with: its page fields as a page record. */
export function pageOf(listing) {
  const list = (value) => (Array.isArray(value) ? value : []);
  // Without undefined fields, in this order: what is sent is what is compared.
  return JSON.parse(
    JSON.stringify({
      format: pageFormat,
      id: listing.id,
      title: listing.title,
      summary: listing.summary,
      icon: listing.icon,
      cover: listing.cover,
      images: list(listing.images),
      videos: list(listing.videos),
      readme: listing.readme,
      docs: listing.docs,
    }),
  );
}

/** The sha256 of a file's bytes, read as a stream. */
export const fileHash = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });

/**
 * A page's content: its texts and the sha256 of each file's bytes in the page's order. File
 * paths are not part of it, so the same pictures under other names are the same page.
 * `locate(name)` answers where a named file is on disk.
 */
export async function pageContent(page, locate) {
  const seen = new Map();
  const of = async (name) => {
    if (typeof name !== 'string' || !name) return null;
    if (!seen.has(name)) seen.set(name, await fileHash(locate(name)));
    return seen.get(name);
  };
  const images = [];
  for (const name of page.images ?? []) images.push(await of(name));
  const videos = [];
  for (const video of page.videos ?? [])
    videos.push([await of(video.path), await of(video.poster)]);
  return {
    title: page.title,
    summary: page.summary,
    docs: page.docs ?? null,
    readme: await of(page.readme),
    icon: await of(page.icon),
    cover: await of(page.cover),
    images,
    videos,
  };
}

/** The parts of a page's content, as people call them. */
const partLabels = {
  title: 'Title',
  summary: 'Summary',
  docs: 'Documentation link',
  readme: 'Text',
  icon: 'Icon',
  cover: 'Cover',
  images: 'Pictures',
  videos: 'Videos',
};

/** The parts in which two page contents differ, by their labels. */
export const differingParts = (one, other) =>
  Object.keys(partLabels)
    .filter((key) => JSON.stringify(one[key]) !== JSON.stringify(other[key]))
    .map((key) => partLabels[key]);

/**
 * The mark of a page's content (`pageContent`) as one value. The marketplace stores the mark of
 * the folder an item's page last came from and answers it; only this command reads a meaning
 * into it.
 */
export const digestOf = (content) =>
  createHash('sha256').update(JSON.stringify(content)).digest('hex');
export const pageDigest = async (page, locate) => digestOf(await pageContent(page, locate));

/**
 * What a hand-in means for the item's page. `state` is the marketplace's answer about the item
 * (`publish.pages.state`), `digest` the folder's page, `choice` what `--page` said.
 *
 * Answers one of:
 * - `{ action: 'version', page }`: hand the version in; `page` says whether its page replaces
 *   the item's (`{ mode: 'folder', digest }`) or the item's stays (`{ mode: 'keep' }`).
 * - `{ action: 'page' }`: the version is published already; hand in only the folder's page.
 * - `{ action: 'none' }`: the version is published and the page needs no change.
 * - `{ action: 'ask' }`: the folder and the website both changed the page; a person decides.
 *
 * `edited` is true while the page shown was last changed on the website.
 */
export function pagePlan({ state, digest, choice }) {
  const fromFolder = { mode: 'folder', digest };
  if (!state.exists) return { action: 'version', page: fromFolder, edited: false };
  const edited = state.origin === 'site';
  // Without a known mark (an item first handed in on the website) the folder counts as changed.
  const changed = state.digest !== digest;
  if (state.versionPublished) {
    if (choice === 'site') return { action: 'none', edited };
    if (choice === 'folder') return { action: changed || edited ? 'page' : 'none', edited };
    if (!changed) return { action: 'none', edited };
    return { action: edited ? 'ask' : 'page', edited };
  }
  if (choice === 'site') return { action: 'version', page: { mode: 'keep' }, edited };
  if (choice === 'folder' || !edited) return { action: 'version', page: fromFolder, edited };
  return changed
    ? { action: 'ask', edited }
    : { action: 'version', page: { mode: 'keep' }, edited };
}
