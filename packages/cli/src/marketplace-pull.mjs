import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  createPublishClient,
  defaultMarketplaceUrl,
  MarketplaceError,
  marketplaceAddress,
  tokenVariable,
  urlVariable,
} from './marketplace-client.mjs';
import { resolveKey } from './marketplace-keys.mjs';
import { findProject } from './project.mjs';
import {
  completeListing,
  insideFolder,
  listingFile,
  marketplaceFolder,
  namedFiles,
  readMarketplaceFolder,
} from './publish-listing.mjs';
import { differingParts, digestOf, fileHash, pageContent, pageOf } from './publish-page.mjs';
import { appName, completeStarter } from './publish-starter.mjs';
import { starterKind } from './starter-archive.mjs';

const usage =
  'Run "bitakit marketplace pull" inside a plugin package (a package.json with a bitakit.plugin entry) or an app handed in as a starter, whose item is published.';
const pictureTypes = ['.svg', '.png', '.webp', '.jpg', '.jpeg'];
const typeOf = (name) => path.posix.extname(name).toLowerCase();
const baseOf = (name) => name.slice(0, name.length - path.posix.extname(name).length);
const isPicture = (name) => pictureTypes.includes(typeOf(name));
/** The page fields the folder's conventions give; pull never writes them into `listing.json`. */
const conventionFields = ['icon', 'cover', 'images', 'videos', 'readme'];

/** File names that keep the page's order when a folder is read in file-name order. */
function inOrder(names) {
  if (names.every((name, index) => index === 0 || names[index - 1] < name)) return names;
  const width = Math.max(2, String(names.length).length);
  return names.map(
    (name, index) => `${String(index + 1).padStart(width, '0')}-${name.replace(/^\d+[-_. ]+/, '')}`,
  );
}

const filesIn = async (directory) =>
  (await readdir(directory, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);

/**
 * Writes an item's page as the marketplace shows it into the `marketplace/` folder of a plugin
 * package or of an app handed in as a starter, by the folder's conventions: `README.md`, `icon.*`, `cover.*`, `screenshots/` (named
 * so that file-name order is the page's order), `videos/` with posters, and `title`, `summary`
 * and `docs` in `listing.json` where they differ from what the package says. Files of those
 * roles that are no longer on the page are removed: only after a yes in a terminal (`prompt`)
 * or with `yes`; without one nothing is written and the result says what would change.
 *
 * Afterwards the marketplace is told that the folder holds the page, so the next
 * `bitakit publish` takes the folder as unchanged. Uses the publisher key as `bitakit publish`
 * does. Answers a result object and never prints; setup problems throw.
 */
export async function pullPage({
  cwd = process.cwd(),
  marketplace,
  yes = false,
  dryRun = false,
  env = process.env,
  prompt,
  log = () => {},
  fetch: request = fetch,
} = {}) {
  const site = marketplaceAddress(marketplace || env[urlVariable] || defaultMarketplaceUrl);
  const project = await findProject(cwd).catch((error) => {
    if (/^No package\.json found/.test(error.message)) return undefined;
    throw error;
  });
  if (!project) throw new Error(usage);
  const typedFile = `${marketplaceFolder}/${listingFile}`;
  const folder = await readMarketplaceFolder(project.root);
  // An app's folder is a page only once it was handed in as a starter.
  const starter = project.kind !== 'plugin';
  if (starter && folder.typed.kind !== starterKind) throw new Error(usage);
  const id = folder.typed.id;
  if (typeof id !== 'string')
    throw new Error(
      `${typedFile} has no "id" yet: an item's page can be pulled once the item is published (bitakit publish).`,
    );
  /** The listing `bitakit publish` would write from the folder: what it says by itself. */
  const complete = (typed, media) =>
    (starter
      ? completeStarter({ typed, manifest: project.manifest, name: appName(project), media, id })
      : completeListing({
          typed,
          manifest: project.manifest,
          metadata: project.metadata,
          pluginId: project.pluginId,
          media,
          id,
        })
    ).listing;
  const typedMedia = conventionFields.filter((field) => folder.typed[field] !== undefined);
  if (typedMedia.length)
    throw new Error(
      `${typedFile} sets ${typedMedia.map((field) => `"${field}"`).join(', ')} itself. Pull writes the text, pictures and videos by the folder's conventions: remove ${typedMedia.length > 1 ? 'those fields' : 'that field'}, then pull again.`,
    );
  const key = await resolveKey(site, { env, slug: id.split('/')[0] });
  if (!key)
    throw new Error(
      `No publisher key for ${site}. On your own computer run bitakit login. In a CI job or on a server set ${tokenVariable}.`,
    );
  const client = createPublishClient({
    url: site,
    token: key.token,
    source: key.source,
    fetch: request,
  });

  const desk = await client.item(id);
  const page = desk.page;
  const isText = (value) => typeof value === 'string' && value !== '';
  if (!page || typeof page !== 'object' || !isText(page.title) || !isText(page.summary))
    throw new MarketplaceError(`${site} sent an unexpected answer. Is it a BitaKit marketplace?`);
  const sitePage = pageOf({ ...page, id });
  const media = namedFiles(sitePage).filter((name) => name !== sitePage.readme);
  // File names come from the marketplace: only paths inside the folder are ever written.
  const outside = namedFiles(sitePage).find((name) => !insideFolder(name));
  if (outside) throw new MarketplaceError(`The page names ${outside}, which is not a file path.`);
  if (media.length && !isText(desk.latest))
    throw new Error(`${id} is hidden on the marketplace, so its page's files cannot be read.`);

  // Where each of the page's files goes in the folder.
  const targets = [];
  const place = (from, to) => {
    targets.push({ from, to });
    return to;
  };
  if (sitePage.icon) place(sitePage.icon, `icon${typeOf(sitePage.icon)}`);
  if (sitePage.cover) place(sitePage.cover, `cover${typeOf(sitePage.cover)}`);
  const pictureNames = inOrder(sitePage.images.map((name) => path.posix.basename(name)));
  sitePage.images.forEach((name, index) => place(name, `screenshots/${pictureNames[index]}`));
  const videoNames = inOrder(sitePage.videos.map((video) => path.posix.basename(video.path)));
  sitePage.videos.forEach((video, index) => {
    place(video.path, `videos/${videoNames[index]}`);
    if (video.poster)
      place(video.poster, `videos/${baseOf(videoNames[index])}${typeOf(video.poster)}`);
  });
  const directory = folder.directory;
  const ownReadme = (await filesIn(directory)).find((name) => name.toLowerCase() === 'readme.md');
  const siteText = sitePage.readme && typeof desk.readme === 'string' ? desk.readme : undefined;
  const currentText = folder.media.readme
    ? await readFile(folder.files.get(folder.media.readme), 'utf8')
    : undefined;
  const readmeTarget = ownReadme ?? 'README.md';

  // Files with one of the folder's roles that the page no longer has.
  const kept = new Set(targets.map((target) => target.to));
  const stale = [];
  for (const name of await filesIn(directory))
    if (/^(icon|cover)$/.test(baseOf(name).toLowerCase()) && isPicture(name) && !kept.has(name))
      stale.push(name);
  for (const name of await filesIn(path.join(directory, 'screenshots')))
    if (isPicture(name) && !kept.has(`screenshots/${name}`)) stale.push(`screenshots/${name}`);
  const inVideos = await filesIn(path.join(directory, 'videos'));
  const videoBases = new Set(
    [...inVideos.filter((name) => typeOf(name) === '.mp4'), ...videoNames].map(baseOf),
  );
  for (const name of inVideos) {
    const role = typeOf(name) === '.mp4' || (isPicture(name) && videoBases.has(baseOf(name)));
    if (role && !kept.has(`videos/${name}`)) stale.push(`videos/${name}`);
  }
  if (siteText === undefined && ownReadme) stale.push(ownReadme);

  // What the package itself says, to type only what the page says differently.
  const typed = { ...folder.typed };
  const derived = complete(typed, { images: [], videos: [] });
  if (derived.title !== sitePage.title) typed.title = sitePage.title;
  if (derived.summary !== sitePage.summary) typed.summary = sitePage.summary;
  if (sitePage.docs ? derived.docs !== sitePage.docs : typed.docs !== undefined) {
    if (sitePage.docs) typed.docs = sitePage.docs;
    else delete typed.docs;
  }
  const typedText = `${JSON.stringify(typed, null, 2)}\n`;
  const typedChanged = typedText !== `${JSON.stringify(folder.typed, null, 2)}\n`;

  const temporary = await mkdtemp(path.join(tmpdir(), 'bitakit-pull-'));
  try {
    // Every file is read before anything in the folder changes.
    const fetched = new Map();
    for (const name of media) {
      log(`Reading ${name}`);
      const file = path.join(temporary, String(fetched.size));
      await pipeline(
        Readable.fromWeb(await client.file(id, desk.latest, name)),
        createWriteStream(file),
      );
      fetched.set(name, file);
    }
    const readmeFile = path.join(temporary, 'readme');
    if (siteText !== undefined) await writeFile(readmeFile, siteText);
    const wanted = await pageContent(sitePage, (name) =>
      name === sitePage.readme ? readmeFile : fetched.get(name),
    );

    const writes = [];
    for (const target of targets) {
      const file = path.join(directory, target.to);
      const same = await fileHash(file).then(
        async (hash) => hash === (await fileHash(fetched.get(target.from))),
        () => false,
      );
      if (!same) writes.push({ to: target.to, from: fetched.get(target.from) });
    }
    if (siteText !== undefined && siteText !== currentText)
      writes.push({ to: readmeTarget, text: siteText });
    if (typedChanged) writes.push({ to: listingFile, text: typedText });

    const inFolder = (name) => `${marketplaceFolder}/${name}`;
    const base = {
      version: 1,
      marketplace: site,
      item: id,
      dryRun,
      write: writes.map((entry) => inFolder(entry.to)),
      remove: stale.map(inFolder),
    };
    if (dryRun) return { ...base, ok: true, applied: false };
    if (stale.length && !yes) {
      const agreed = prompt
        ? await prompt.confirm(
            `Remove ${stale.length === 1 ? inFolder(stale[0]) : `${stale.length} files`} that ${stale.length === 1 ? 'is' : 'are'} no longer on the page?`,
          )
        : false;
      if (!agreed)
        return {
          ...base,
          ok: false,
          applied: false,
          issues: [
            {
              source: marketplaceFolder,
              message: `The page no longer has ${stale.map(inFolder).join(', ')}. Nothing was written: run again with --yes to remove ${stale.length === 1 ? 'it' : 'them'}.`,
            },
          ],
        };
    }

    for (const name of stale) await rm(path.join(directory, name), { force: true });
    for (const entry of writes) {
      const file = path.join(directory, entry.to);
      await mkdir(path.dirname(file), { recursive: true });
      if (entry.text === undefined) await copyFile(entry.from, file);
      else await writeFile(file, entry.text);
    }

    // The folder as `bitakit publish` reads it now, against the page that was pulled.
    const now = await readMarketplaceFolder(project.root);
    const listing = complete(now.typed, now.media);
    const content = await pageContent(pageOf(listing), (name) => now.files.get(name));
    const differs = differingParts(content, wanted);
    const done = { ...base, ok: true, applied: true, differs };
    if (differs.length) return { ...done, synced: false };
    try {
      await client.pageSynced(id, digestOf(content), desk.revision);
      return { ...done, synced: true };
    } catch (error) {
      if (!(error instanceof MarketplaceError)) throw error;
      return {
        ...done,
        ok: false,
        synced: false,
        issues: [{ source: 'page', message: error.message }],
      };
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** The result of `pullPage` as lines for a terminal. */
export function formatPull(result) {
  const lines = [`The page of ${result.item} ← ${result.marketplace}`];
  const list = (title, values) => {
    if (values.length) lines.push('', title, ...values.map((value) => `  - ${value}`));
  };
  const would = !result.applied;
  list(would ? 'Would write:' : 'Wrote:', result.write);
  list(would ? 'Would remove:' : 'Removed:', result.remove);
  if (!result.write.length && !result.remove.length)
    lines.push('', `${marketplaceFolder}/ already holds the page.`);
  if (result.issues?.length) {
    lines.push('', 'To fix:');
    for (const issue of result.issues)
      lines.push(`  - ${issue.source ? `${issue.source}: ` : ''}${issue.message}`);
  }
  if (result.differs?.length)
    lines.push(
      '',
      `The folder still differs from the website's page in: ${result.differs.join(', ')}.`,
      `The folder's conventions cannot say this page exactly; the next bitakit publish asks which page stays.`,
    );
  else if (result.synced && (result.write.length || result.remove.length))
    lines.push('', 'The marketplace knows this folder holds the page; commit the changes.');
  else if (result.dryRun && result.ok) lines.push('', 'Nothing was written (--dry-run).');
  return lines;
}
