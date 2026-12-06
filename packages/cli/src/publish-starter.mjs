import { lstat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import semver from 'semver';
import { MarketplaceError } from './marketplace-client.mjs';
import {
  httpsAddress,
  itemIdPattern,
  listingFile,
  listingFormat,
  marketplaceFolder,
  readMarketplaceFolder,
  slugOf,
} from './publish-listing.mjs';
import {
  packStarter,
  setupFile,
  starterArchiveFiles,
  starterFormat,
  starterKind,
} from './starter-archive.mjs';
import { titleOf } from './templates.mjs';

// What `bitakit publish` reads from an app to hand it in as a starter: a complete app people
// create with `create-app --starter <id>`. The app's folder is the starter as it is; its
// `marketplace/` folder is the item's page and never part of the archive.

const typedFile = `${marketplaceFolder}/${listingFile}`;
/** A name as a file name part: lowercase letters, digits, `.`, `_` and `-`. */
const fileSlug = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|-+$/g, '') || 'starter';

/**
 * Completes what the developer typed in `marketplace/listing.json` with what the app says, as
 * `completeListing` does for a package. A description (title, summary, docs, pictures, needs,
 * product) that is typed wins; `product` is what the app connects to and `*` (an app of its own)
 * without one. The facts come from the app alone: `version` from `package.json`, the kind
 * `bitakit.starter` and the artifact, the archive this command packs (`archive.sha256`, missing
 * while nothing is packed). `name` is the package name, or the folder's when it has none.
 * Answers `{ listing, issues }`; issues name their file.
 */
export function completeStarter({ typed = {}, manifest, name, media, id, archive }) {
  const issues = [];
  const fail = (source, message) => issues.push({ source, message });
  const {
    format,
    version,
    kind,
    artifact,
    id: typedId,
    product,
    title,
    summary,
    icon,
    cover,
    images,
    videos,
    readme,
    docs,
    ...rest
  } = typed;

  if (manifest.version === undefined)
    fail(
      'package.json',
      'Add a "version", such as "1.0.0": each version of a starter is published under its own.',
    );
  else if (semver.valid(manifest.version) !== manifest.version)
    fail('package.json', `"version" ${JSON.stringify(manifest.version)} is not a semver version.`);
  const fact = (field, typedValue, actual, from) => {
    if (typedValue !== undefined && typedValue !== actual)
      fail(
        typedFile,
        `${field} is ${JSON.stringify(typedValue)}, but ${from} ${JSON.stringify(actual)}. Remove the field.`,
      );
  };
  fact('format', format, listingFormat, 'this command writes');
  fact('version', version, manifest.version, 'package.json says');
  if (kind !== undefined && kind !== starterKind)
    fail(
      typedFile,
      `kind is ${JSON.stringify(kind)}, but an app is handed in as "${starterKind}". Set it to that or remove the field.`,
    );
  if (artifact !== undefined)
    fail(
      typedFile,
      'Remove "artifact": the archive is packed from this folder, with its name and hash.',
    );
  const description = summary ?? manifest.description;
  if (typeof description !== 'string' || !description.trim())
    fail(
      'package.json',
      `Add a "description": it is the item's summary (or set "summary" in ${typedFile}).`,
    );

  const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const itemId = typedId ?? id;
  const slug = fileSlug(typeof itemId === 'string' ? (itemId.split('/')[1] ?? itemId) : name);
  const listing = {
    format: listingFormat,
    id: itemId,
    version: manifest.version,
    kind: starterKind,
    // What the app connects to (a product, with the versions it works with); `*`: on its own.
    product: product === undefined || isRecord(product) ? { id: '*', ...product } : product,
    title: title ?? manifest.bitakit?.title ?? titleOf(slugOf(name)),
    summary: description,
    icon: icon ?? media.icon,
    cover: cover ?? media.cover,
    images: images ?? (media.images.length ? media.images : undefined),
    videos: videos ?? (media.videos.length ? media.videos : undefined),
    readme: readme ?? media.readme,
    docs: docs ?? httpsAddress(manifest.homepage),
    ...rest,
    artifact: {
      type: 'file',
      path: `${slug}-${fileSlug(manifest.version ?? '0.0.0')}.tgz`,
      format: starterFormat,
      sha256: archive?.sha256,
    },
  };
  // Without undefined fields, in the order above: what is uploaded is what is printed.
  return { listing: JSON.parse(JSON.stringify(listing)), issues };
}

/** An app's name for its listing: the package name, or the folder's when it has none. */
export const appName = ({ root, manifest }) =>
  typeof manifest.name === 'string' && manifest.name ? manifest.name : path.basename(root);

const pageReason = "the item's page";

/** What the rules kept out of the archive, in words: one line per reason. */
function leftOutLines(leftOut) {
  const byReason = new Map();
  for (const { path: file, reason } of leftOut)
    byReason.set(reason, [...(byReason.get(reason) ?? []), file]);
  return [...byReason].map(([reason, files]) =>
    reason === pageReason
      ? `${marketplaceFolder}/ (${reason})`
      : files.length > 3
        ? `${files.length} files (${reason}), such as ${files[0]}`
        : `${files.join(', ')} (${reason})`,
  );
}

/**
 * One version from an app's folder: the files Git tracks become the archive, `marketplace/` the
 * item's page and `package.json` the facts. Asks only for the item id on the first publish.
 * Answers what `publish` hands in, with `archive` (`path`, `size`, `sha256`, `files` and the
 * `leftOut` lines) and `cleanup`, which removes the packed archive again.
 */
export async function starterVersion(project, { dryRun, client, prompt }) {
  const { root, manifest } = project;
  const name = appName(project);
  const folder = await readMarketplaceFolder(root);
  const hints = [...folder.hints];
  const slug = fileSlug(slugOf(name));
  const { files, leftOut } = await starterArchiveFiles(root, { pageFolder: marketplaceFolder });
  const contents = { files, leftOut: leftOutLines(leftOut) };
  const result = (listing, issues, extra = {}) => ({
    type: 'starter',
    listing,
    issues,
    hints,
    ignored: folder.ignored.map((file) => `${marketplaceFolder}/${file}`),
    entries: [],
    archive: contents,
    ...extra,
  });

  // What the app itself gets wrong is said before anything is packed or asked.
  const complete = (id, archive) =>
    completeStarter({ typed: folder.typed, manifest, name, media: folder.media, id, archive });
  const first = complete(folder.typed.id ?? `<publisher>/${slug}`, undefined);
  if (!files.some((file) => file.path === 'package.json'))
    first.issues.push({
      source: 'package.json',
      message: 'Git ignores package.json here, so the starter would have none.',
    });
  if (first.issues.length) return result(first.listing, first.issues);

  const tracked = leftOut.filter((entry) => entry.reason === 'an environment file');
  if (tracked.length)
    hints.push(
      `${tracked.map((entry) => entry.path).join(', ')}: Git tracks ${tracked.length > 1 ? 'these environment files' : 'this environment file'}, but a starter never holds one. Put the names in ${setupFile}.`,
    );
  const links = leftOut.filter((entry) => entry.reason === 'a symbolic link');
  if (links.length)
    hints.push(
      `Left out ${links.length === 1 ? 'a symbolic link' : `${links.length} symbolic links`} (${links
        .slice(0, 3)
        .map((entry) => entry.path)
        .join(', ')}${links.length > 3 ? ', …' : ''}): a starter holds only files.`,
    );
  if (!files.some((file) => file.path === setupFile)) {
    const own = [];
    for (const file of ['.env', '.env.local'])
      if (await lstat(path.join(root, file)).catch(() => undefined)) own.push(file);
    if (own.length)
      hints.push(
        `The app reads ${own.join(' and ')}, which stays here. Add ${setupFile} with the names it needs: the comment above each one is the question a new app's creator is asked.`,
      );
  }

  const directory = await mkdtemp(path.join(tmpdir(), 'bitakit-starter-'));
  const cleanup = () => rm(directory, { recursive: true, force: true });
  try {
    const packedFile = path.join(directory, 'starter.tgz');
    const packed = await packStarter(root, files, packedFile);

    let id = folder.typed.id;
    let newId;
    if (id === undefined && dryRun)
      hints.push(`The first publish asks for the item id and writes it to ${typedFile}.`);
    if (id === undefined && !dryRun) {
      const { publisher } = await client.overview();
      if (typeof publisher?.slug !== 'string')
        throw new MarketplaceError('The marketplace did not say which publisher this key is for.');
      const proposal = `${publisher.slug}/${slug}`;
      id = prompt ? await prompt.text('Item id', proposal) : proposal;
      if (!itemIdPattern.test(id))
        throw new Error(
          `"${id}" is not an item id. Use "<publisher>/<slug>" in lowercase, for example "${publisher.slug}/my-starter", or set "id" in ${typedFile}.`,
        );
      newId = id;
    }

    const { listing, issues } = complete(id ?? `<publisher>/${slug}`, packed);
    const archive = { path: listing.artifact.path, ...packed, ...contents };
    if (issues.length) {
      await cleanup();
      return result(listing, issues, { archive });
    }
    const text = `${JSON.stringify(listing, null, 2)}\n`;
    // The folder is marked as a starter with its id, so the next publish asks nothing.
    const marked = folder.typed.kind === starterKind;
    const { id: _id, kind: _kind, ...typed } = folder.typed;
    return result(listing, [], {
      archive,
      text,
      locate: (file) =>
        file === listing.artifact.path
          ? packedFile
          : (folder.files.get(file) ?? path.join(folder.directory, file)),
      source: typedFile,
      write:
        newId || !marked
          ? {
              file: path.join(folder.directory, listingFile),
              value: { id: newId ?? folder.typed.id, kind: starterKind, ...typed },
            }
          : undefined,
      cleanup,
    });
  } catch (error) {
    await cleanup();
    throw error;
  }
}
