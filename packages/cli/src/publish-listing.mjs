import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import semver from 'semver';
import { titleOf } from './templates.mjs';

// What `bitakit publish` reads from a plugin package to write one version's listing
// (`bitakit.listing@1`, the format `@bitakit/marketplace` defines). The marketplace checks the
// result with that format's own schema; nothing here validates in its place.

export const listingFormat = 'bitakit.listing@1';
/** The kind of every npm package: it follows from the artifact and is never chosen. */
export const pluginKind = 'bitakit.plugin';
/** The folder of a package that holds its marketplace page. */
export const marketplaceFolder = 'marketplace';
export const listingFile = 'listing.json';
/** The scene list `bitakit marketplace shots` reads: a tool's input, never part of the page. */
export const shotsFile = 'shots.json';
/** `<publisher>/<slug>`, as the format's item ids. */
export const itemIdPattern = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

const pictureTypes = ['.svg', '.png', '.webp', '.jpg', '.jpeg'];
const typeOf = (name) => path.extname(name).toLowerCase();
const isPicture = (name) => pictureTypes.includes(typeOf(name));
const baseOf = (name) => name.slice(0, name.length - path.extname(name).length);

/** The visible files of a folder, by name; none when the folder is missing. */
async function filesOf(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/** A JSON file's object, or undefined when the file is missing. Other content is an error. */
export async function readJsonObject(file) {
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  if (text === undefined) return undefined;
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${error.message}`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${file} must hold a JSON object.`);
  return value;
}

/**
 * Reads a package's `marketplace/` folder by its conventions:
 *
 * - `listing.json`: only the fields the developer sets (`typed`).
 * - `README.md`: the page's text; the package's own README otherwise.
 * - `icon.*` and `cover.*`: one picture each (svg, png, webp, jpg).
 * - `screenshots/`: pictures, shown in file-name order.
 * - `videos/`: MP4 files; a picture with a video's name is its poster.
 *
 * `media` holds the listing's paths (relative to `listing.json`), `files` where each one is on
 * disk, `hints` what a good page still lacks and `ignored` the files without a role. A missing
 * folder is an empty page, not an error.
 */
export async function readMarketplaceFolder(root) {
  const directory = path.join(root, marketplaceFolder);
  const typed = (await readJsonObject(path.join(directory, listingFile))) ?? {};
  const files = new Map();
  const ignored = [];
  const hints = [];
  const media = { images: [], videos: [] };
  const place = (listingPath, file) => {
    files.set(listingPath, file);
    return listingPath;
  };

  const top = await filesOf(directory);
  const single = (role) => {
    const found = pictureTypes
      .map((type) => top.find((name) => name.toLowerCase() === `${role}${type}`))
      .filter(Boolean);
    if (found.length > 1)
      hints.push(`Several ${role} pictures (${found.join(', ')}): ${found[0]} is used.`);
    return found[0] ? place(found[0], path.join(directory, found[0])) : undefined;
  };
  media.icon = single('icon');
  media.cover = single('cover');

  const isReadme = (name) => name.toLowerCase() === 'readme.md';
  const ownReadme = top.find(isReadme);
  const packageReadme = ownReadme ? undefined : (await filesOf(root)).find(isReadme);
  if (ownReadme) media.readme = place(ownReadme, path.join(directory, ownReadme));
  else if (packageReadme) media.readme = place('README.md', path.join(root, packageReadme));

  for (const name of top)
    if (name !== listingFile && name !== shotsFile && name !== ownReadme && !files.has(name))
      ignored.push(name);

  for (const name of await filesOf(path.join(directory, 'screenshots'))) {
    const listingPath = `screenshots/${name}`;
    if (isPicture(name))
      media.images.push(place(listingPath, path.join(directory, 'screenshots', name)));
    else ignored.push(listingPath);
  }

  const inVideos = await filesOf(path.join(directory, 'videos'));
  const posters = new Set();
  for (const name of inVideos.filter((entry) => typeOf(entry) === '.mp4')) {
    const poster = pictureTypes
      .map((type) => inVideos.find((entry) => entry === `${baseOf(name)}${type}`))
      .find(Boolean);
    if (poster) posters.add(poster);
    media.videos.push({
      path: place(`videos/${name}`, path.join(directory, 'videos', name)),
      ...(poster
        ? { poster: place(`videos/${poster}`, path.join(directory, 'videos', poster)) }
        : {}),
    });
  }
  for (const name of inVideos)
    if (typeOf(name) !== '.mp4' && !posters.has(name)) ignored.push(`videos/${name}`);

  const at = (file) => `${marketplaceFolder}/${file}`;
  if (!media.icon)
    hints.push(`No icon: the item shows a placeholder. Add ${at('icon.svg')} (square).`);
  if (!media.cover) hints.push(`No cover: cards show a placeholder. Add ${at('cover.png')}.`);
  if (!media.images.length && !media.videos.length)
    hints.push(`No screenshots: add pictures to ${at('screenshots/')} (shown in file-name order).`);
  if (!media.readme) hints.push('No README.md: the item page has no text.');
  return { directory, typed, media, files, hints, ignored };
}

/** The files a listing names, each once: what is uploaded beside `listing.json`. */
export function namedFiles(listing) {
  const list = (value) => (Array.isArray(value) ? value : []);
  return [
    ...new Set(
      [
        listing.readme,
        listing.icon,
        listing.cover,
        ...list(listing.images),
        ...list(listing.videos).flatMap((video) => [video?.path, video?.poster]),
        listing.artifact?.type === 'file' ? listing.artifact.path : undefined,
      ].filter((file) => typeof file === 'string' && file !== ''),
    ),
  ];
}

/** True for a path that stays inside the listing's folder: relative, forward slashes, no `..`. */
export const insideFolder = (file) =>
  !file.startsWith('/') &&
  !file.includes('\\') &&
  !/^[a-zA-Z]:/.test(file) &&
  !file.split('/').some((part) => part === '..' || part === '');

/** The part of a package name after its scope: the proposed item slug. */
export const slugOf = (name) => String(name).replace(/^@[^/]+\//, '');

/** The value when it is an https address, else undefined: the only links a listing carries. */
export const httpsAddress = (value) => {
  try {
    return new URL(value).protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Completes what the developer typed in `marketplace/listing.json` with what the package says.
 * A description (title, summary, docs, pictures, needs, product) that is typed wins. A fact
 * (format, version, kind, artifact) comes from the package alone, and a typed one that differs is
 * an issue. Fields this command does not know are kept, so the marketplace judges them.
 *
 * `id` is the item id when the file has none yet; `integrity` npm's for this version (missing
 * while the version is not on npm). Answers `{ listing, issues }`; issues name their file.
 */
export function completeListing({
  typed = {},
  manifest,
  metadata = {},
  pluginId,
  media,
  id,
  integrity,
}) {
  const issues = [];
  const typedFile = `${marketplaceFolder}/${listingFile}`;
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
    needs,
    ...rest
  } = typed;
  const name = manifest.name;

  if (typeof name !== 'string' || !name) fail('package.json', 'Add a "name".');
  if (manifest.private === true)
    fail(
      'package.json',
      '"private": true keeps the package off npm; the marketplace lists packages published there.',
    );
  if (semver.valid(manifest.version) !== manifest.version)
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
  fact('kind', kind, pluginKind, 'an npm package is always');
  const npm = { type: 'npm', name, version: manifest.version, integrity };
  if (artifact !== undefined) {
    const same =
      artifact &&
      typeof artifact === 'object' &&
      Object.entries(artifact).every(
        ([key, value]) => npm[key] === undefined || npm[key] === value,
      );
    if (!same)
      fail(
        typedFile,
        `artifact differs from this package (${name}@${manifest.version} on npm). Remove the field: it is read from package.json and npm.`,
      );
  }

  const members = Array.isArray(metadata.memberOf) ? metadata.memberOf : [];
  if (members.length > 1 && typeof product?.id !== 'string')
    fail(
      typedFile,
      `bitakit.memberOf names several products (${members.join(', ')}); a listing has one. Set "product": { "id": "<one of them>" }.`,
    );
  const description = summary ?? manifest.description;
  if (typeof description !== 'string' || !description.trim())
    fail(
      'package.json',
      `Add a "description": it is the item's summary (or set "summary" in ${typedFile}).`,
    );

  const dependencies = Array.isArray(metadata.dependencies)
    ? metadata.dependencies.filter((entry) => typeof entry === 'string' && entry)
    : [];
  const plugins = needs?.plugins ?? dependencies.map((entry) => ({ id: entry }));
  const setup = needs?.setup ?? [];
  const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const listing = {
    format: listingFormat,
    id: typedId ?? id,
    version: manifest.version,
    kind: pluginKind,
    // `*`: every BitaKit app. A typed range joins the product read from bitakit.memberOf.
    product:
      product === undefined || isRecord(product)
        ? { id: members.length === 1 ? members[0] : '*', ...product }
        : product,
    title: title ?? metadata.title ?? titleOf(pluginId ?? slugOf(name ?? '')),
    summary: description,
    icon: icon ?? media.icon,
    cover: cover ?? media.cover,
    images: images ?? (media.images.length ? media.images : undefined),
    videos: videos ?? (media.videos.length ? media.videos : undefined),
    readme: readme ?? media.readme,
    docs: docs ?? httpsAddress(manifest.homepage),
    ...rest,
    needs: plugins.length || setup.length || needs ? { plugins, setup } : undefined,
    artifact: npm,
  };
  // Without undefined fields, in the order above: what is uploaded is what is printed.
  return { listing: JSON.parse(JSON.stringify(listing)), issues };
}
