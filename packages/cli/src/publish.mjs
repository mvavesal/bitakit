import { spawn } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { detect } from 'package-manager-detector';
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
  itemIdPattern,
  listingFile,
  marketplaceFolder,
  namedFiles,
  readJsonObject,
  readMarketplaceFolder,
  slugOf,
} from './publish-listing.mjs';

const usage =
  'Run "bitakit publish" inside a plugin package (a package.json with a bitakit.plugin entry), or name a folder that holds one version with its complete listing.json.';

/**
 * npm's integrity of one published version, or undefined when npm does not have it. Reads the
 * registry npm itself is configured for (`npm_config_registry`), the public one otherwise.
 */
export async function npmIntegrity(name, version, { env = process.env, fetch: request = fetch }) {
  const registry = (env.npm_config_registry || 'https://registry.npmjs.org').replace(/\/+$/, '');
  const packagePath = name.startsWith('@')
    ? `@${encodeURIComponent(name.slice(1))}`
    : encodeURIComponent(name);
  let response;
  try {
    response = await request(`${registry}/${packagePath}/${encodeURIComponent(version)}`, {
      headers: { accept: 'application/json' },
    });
  } catch (error) {
    throw new Error(`npm could not be reached (${registry}); try again later.`, { cause: error });
  }
  if (response.status === 404) return undefined;
  if (!response.ok)
    throw new Error(`npm answered ${response.status} for ${name}@${version}; try again later.`);
  const body = await response.json().catch(() => undefined);
  return typeof body?.dist?.integrity === 'string' ? body.dist.integrity : undefined;
}

/** `<manager> publish` for the project's package manager; undefined when it has no plain form. */
async function publishCommand(root) {
  const manager = await detect({ cwd: root }).catch(() => null);
  const name = manager?.name ?? 'npm';
  return ['npm', 'pnpm', 'bun'].includes(name) ? [name, 'publish'] : undefined;
}

function runCommand(command, args, cwd) {
  return new Promise((resolve, reject) => {
    // The package manager asks for a one-time password itself, so it owns the terminal.
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.once('error', () => reject(new Error(`Could not start ${command}.`)));
    child.once('exit', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(' ')} failed (exit ${code}).`)),
    );
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A folder that holds one finished version: its `listing.json` names the artifact itself. */
const isComplete = (listing) => listing?.format !== undefined && listing?.artifact !== undefined;

/** The files to hand in, with their sizes; a named file that is missing is an issue. */
async function entriesOf(listing, text, locate, source) {
  const entries = [{ path: listingFile, size: Buffer.byteLength(text), text }];
  const issues = [];
  for (const name of namedFiles(listing)) {
    const file = insideFolder(name) ? locate(name) : undefined;
    const size = file
      ? await stat(file).then(
          (found) => (found.isFile() ? found.size : undefined),
          () => undefined,
        )
      : undefined;
    if (size === undefined)
      issues.push({
        source,
        message: file
          ? `${listingFile} names ${name}, but the folder has no such file.`
          : `${name} is not a path inside the folder.`,
      });
    else entries.push({ path: name, size, file });
  }
  return { entries, issues };
}

/** One version from a folder as it is: today's hand-written or exported version folder. */
async function folderVersion(target, listing) {
  // Sent as it is on disk: the marketplace keeps the text the publisher wrote.
  const text = await readFile(path.join(target, listingFile), 'utf8');
  const { entries, issues } = await entriesOf(
    listing,
    text,
    (name) => path.join(target, name),
    listingFile,
  );
  return { type: 'folder', listing, entries, issues, hints: [] };
}

/**
 * One version from a plugin package: `marketplace/` and `package.json` say what it is, npm says
 * what was published. Asks only for what nothing can say: the item id on the first publish, and
 * whether to publish to npm when this version is not there yet.
 */
async function packageVersion(project, context) {
  const { dryRun, client, prompt, env, request, run, wait, log } = context;
  const { root, manifest, metadata, pluginId } = project;
  const folder = await readMarketplaceFolder(root);
  const hints = [...folder.hints];
  const typedFile = `${marketplaceFolder}/${listingFile}`;
  const complete = (id, integrity) =>
    completeListing({
      typed: folder.typed,
      manifest,
      metadata,
      pluginId,
      media: folder.media,
      id,
      integrity,
    });
  const slug = slugOf(manifest.name ?? pluginId);
  const result = (listing, issues, extra = {}) => ({
    type: 'package',
    listing,
    issues,
    hints,
    ignored: folder.ignored.map((name) => `${marketplaceFolder}/${name}`),
    entries: [],
    ...extra,
  });

  // What the package itself gets wrong is said before anything is asked or looked up.
  const first = complete(folder.typed.id ?? `<publisher>/${slug}`, undefined);
  if (first.issues.length) return result(first.listing, first.issues);

  const name = `${manifest.name}@${manifest.version}`;
  const lookup = () => npmIntegrity(manifest.name, manifest.version, { env, fetch: request });
  // A dry run still shows the listing when npm cannot be asked.
  let unreachable = false;
  let integrity = await lookup().catch((error) => {
    if (!dryRun) throw error;
    unreachable = true;
    hints.push(`${error.message} The listing shown has no artifact.integrity.`);
    return undefined;
  });
  if (!integrity && dryRun && !unreachable)
    hints.push(`${name} is not on npm yet; the marketplace lists it once it is published there.`);
  if (!integrity && !dryRun) {
    const command = prompt ? await publishCommand(root) : undefined;
    if (
      !command ||
      !(await prompt.confirm(`${name} is not on npm yet. Run "${command.join(' ')}" now?`))
    )
      return result(first.listing, [
        {
          source: 'package.json',
          message: `${name} is not on npm. Publish it there first (npm publish), then run bitakit publish again.`,
        },
      ]);
    await run(command[0], command.slice(1), root);
    // The registry may need a moment before it shows a new version.
    for (let attempt = 0; attempt < 10 && !integrity; attempt += 1) {
      if (attempt) await wait(3000);
      integrity = await lookup();
    }
    if (!integrity)
      throw new Error(
        `${name} does not show on npm yet. Wait a moment, then run bitakit publish again.`,
      );
    log(`${name} is on npm.`);
  }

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
        `"${id}" is not an item id. Use "<publisher>/<slug>" in lowercase, for example "${publisher.slug}/my-plugin", or set "id" in ${typedFile}.`,
      );
    newId = id;
  }

  const { listing, issues } = complete(id ?? `<publisher>/${slug}`, integrity);
  if (issues.length) return result(listing, issues);
  const text = `${JSON.stringify(listing, null, 2)}\n`;
  const located = await entriesOf(
    listing,
    text,
    (file) => folder.files.get(file) ?? path.join(folder.directory, file),
    typedFile,
  );
  return result(listing, located.issues, {
    entries: located.entries,
    newId,
    typedFile: path.join(folder.directory, listingFile),
    typed: folder.typed,
  });
}

/**
 * Hands one version in to a marketplace as a draft: a plugin package's (`marketplace/` folder,
 * `package.json`, npm) or a complete version folder's. Answers a result object and never prints;
 * `log` receives progress lines. `prompt` (`{ text(question, fallback), confirm(question) }`) is
 * given only in a terminal: without it nothing is asked, the proposed item id is taken and a
 * draft is submitted only with `submit`. `dryRun` reads and sends nothing to the marketplace.
 *
 * The publisher key comes from `BITAKIT_MARKETPLACE_TOKEN`, else from `bitakit login` (the key
 * stored on this computer for the item's publisher); it is sent only to the marketplace's own
 * operations. Setup problems throw; what the developer has to fix is in `issues`.
 */
export async function publish({
  cwd = process.cwd(),
  folder,
  submit = false,
  dryRun = false,
  marketplace,
  env = process.env,
  prompt,
  log = () => {},
  fetch: request = fetch,
  run = runCommand,
  wait = delay,
} = {}) {
  const site = marketplaceAddress(marketplace || env[urlVariable] || defaultMarketplaceUrl);
  const target = path.resolve(cwd, folder ?? '.');
  const isDirectory = await stat(target).then(
    (found) => found.isDirectory(),
    () => false,
  );
  if (!isDirectory) throw new Error(`${folder ?? target} is not a folder. ${usage}`);
  const here = await readJsonObject(path.join(target, listingFile));
  let project;
  if (!isComplete(here)) {
    // Only "no package at all" becomes the usage hint; a broken package.json says so itself.
    project = await findProject(target).catch((error) => {
      if (/^No package\.json found/.test(error.message)) return undefined;
      throw error;
    });
    if (project?.kind !== 'plugin') throw new Error(usage);
  }

  let client;
  if (!dryRun) {
    // Among several stored keys, the one of the publisher the item id names.
    const typedId = project
      ? (await readJsonObject(path.join(project.root, marketplaceFolder, listingFile)))?.id
      : here.id;
    const slug = typeof typedId === 'string' ? typedId.split('/')[0] : undefined;
    const key = await resolveKey(site, { env, slug });
    if (!key)
      throw new Error(
        `No publisher key for ${site}. On your own computer run bitakit login. In a CI job or on a server set ${tokenVariable}: owners and admins create that key on the marketplace under Settings › Organization › API keys. Keep it out of the repository; --dry-run needs none.`,
      );
    client = createPublishClient({
      url: site,
      token: key.token,
      source: key.source,
      fetch: request,
    });
  }

  const source = project
    ? await packageVersion(project, { dryRun, client, prompt, env, request, run, wait, log })
    : await folderVersion(target, here);
  const { listing, entries, hints } = source;
  const base = {
    version: 1,
    type: source.type,
    marketplace: site,
    dryRun,
    item: listing.id,
    itemVersion: listing.version,
    listing,
    files: entries.map(({ path: file, size }) => ({ path: file, size })),
    hints,
    ignored: source.ignored ?? [],
    wrote: [],
  };
  const failed = (issues, extra = {}) => ({ ...base, ...extra, ok: false, issues });
  if (source.issues.length) return failed(source.issues);
  if (dryRun) return { ...base, ok: true };

  log(`Checking ${listing.id} ${listing.version} with ${site}`);
  const started = await client.start(
    entries.map(({ path: file, size, text }) => ({
      path: file,
      size,
      ...(text === undefined ? {} : { text }),
    })),
  );
  if (Array.isArray(started.issues)) return failed(started.issues);

  // The marketplace took the id, so it is kept: the team and the CI job publish the same item.
  const wrote = [];
  if (source.newId) {
    await mkdir(path.dirname(source.typedFile), { recursive: true });
    await writeFile(
      source.typedFile,
      `${JSON.stringify({ id: source.newId, ...source.typed }, null, 2)}\n`,
    );
    wrote.push(path.relative(cwd, source.typedFile).split(path.sep).join('/'));
  }

  const local = new Map(entries.map((entry) => [entry.path, entry]));
  for (const upload of started.files ?? []) {
    const entry = local.get(upload.path);
    if (!entry?.file)
      throw new MarketplaceError(
        `The marketplace asked for ${upload.path}, which was not offered.`,
      );
    log(`Uploading ${upload.path} (${formatSize(entry.size)})`);
    await client.put(upload, entry.file);
  }
  const finished = await client.finish(started.id);
  if (Array.isArray(finished.issues)) return failed(finished.issues, { wrote });

  const draft = { id: finished.id, preview: client.previewUrl(finished.id) };
  const done = { ...base, wrote, draft };
  const wanted =
    submit ||
    (prompt
      ? await prompt.confirm(`Submit ${listing.id} ${listing.version} for review now?`)
      : false);
  if (!wanted) return { ...done, ok: true, status: 'draft' };
  try {
    const { status } = await client.submit(finished.id);
    return {
      ...done,
      ok: true,
      status,
      // An official publisher's version is in the catalog at once, on its item page.
      ...(status === 'approved' ? { page: `${site}/${listing.id}` } : {}),
    };
  } catch (error) {
    if (!(error instanceof MarketplaceError)) throw error;
    // The draft is saved; only handing it in failed.
    return {
      ...done,
      ok: false,
      status: 'draft',
      issues: [{ source: 'submit', message: error.message }],
    };
  }
}

export function formatSize(bytes) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} kB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** The result of `publish` as lines for a terminal. */
export function formatPublish(result) {
  const lines = [];
  const what = result.type === 'package' ? 'npm package' : 'version folder';
  lines.push(
    `${result.item} ${result.itemVersion} (${what}) → ${result.marketplace}`,
    '',
    result.dryRun ? 'Would hand in:' : 'Files:',
  );
  const width = Math.max(0, ...result.files.map((file) => file.path.length));
  for (const file of result.files)
    lines.push(`  ${file.path.padEnd(width)}  ${formatSize(file.size)}`);
  if (result.dryRun) lines.push('', 'listing.json:', JSON.stringify(result.listing, null, 2));
  if (result.ignored.length)
    lines.push('', 'Not part of the page (no role in the folder):', ...indent(result.ignored));
  if (result.hints.length) lines.push('', 'Hints:', ...indent(result.hints));
  if (result.wrote.length) lines.push('', 'Wrote (commit it):', ...indent(result.wrote));
  if (result.issues?.length) {
    lines.push('', result.draft ? 'Not submitted:' : 'To fix:');
    for (const issue of result.issues)
      lines.push(`  - ${issue.source ? `${issue.source}: ` : ''}${issue.message}`);
  }
  if (result.draft) {
    const state = {
      draft: 'Draft saved. Only members of your publisher see it:',
      submitted: 'Submitted for review. Follow it here:',
      approved: 'Published:',
    }[result.status];
    lines.push('', state ?? 'Draft:', `  ${result.page ?? result.draft.preview}`);
    if (result.status === 'draft' && result.ok)
      lines.push('', 'Submit it on that page, or run this command again with --submit.');
  } else if (result.dryRun && result.ok) lines.push('', 'Nothing was sent (--dry-run).');
  return lines;
}

const indent = (values) => values.map((value) => `  - ${value}`);
