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
import { pageChoices, pageDigest, pageOf, pagePlan } from './publish-page.mjs';
import { starterVersion } from './publish-starter.mjs';
import { starterKind } from './starter-archive.mjs';

const usage =
  'Run "bitakit publish" inside a plugin package (a package.json with a bitakit.plugin entry) or inside an app with --starter, or name a folder that holds one version with its complete listing.json.';
const starterUsage = `This folder is an app, not a plugin package. To hand it in as a Starter (a complete app people create with one command), run bitakit publish --starter; ${marketplaceFolder}/${listingFile} then remembers it.`;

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

/**
 * The files to hand in, with their sizes; a named file that is missing is an issue. `locate`
 * answers where a file the listing names is on disk, `source` the file the issues name. The page
 * check (`marketplace-check.mjs`) reads the same issues.
 */
export async function entriesOf(listing, text, locate, source) {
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
  // Whether npm has this version, for a dry run's page check; undefined while npm was not asked
  // or could not be reached.
  let onNpm;
  const result = (listing, issues, extra = {}) => ({
    type: 'package',
    listing,
    issues,
    hints,
    ignored: folder.ignored.map((name) => `${marketplaceFolder}/${name}`),
    entries: [],
    ...(onNpm === undefined ? {} : { onNpm }),
    ...extra,
  });
  const locate = (file) => folder.files.get(file) ?? path.join(folder.directory, file);
  // A listing that is refused still names its files. One that is missing is said together with
  // the other issues, as `bitakit marketplace check` says it, so one run lists everything there
  // is to fix and a dry run's page check never has fewer errors than that command.
  const refused = async (listing, issues) =>
    result(listing, [...issues, ...(await entriesOf(listing, '', locate, typedFile)).issues]);

  // What the package itself gets wrong is said before anything is asked or looked up.
  const first = complete(folder.typed.id ?? `<publisher>/${slug}`, undefined);
  if (first.issues.length) return refused(first.listing, first.issues);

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
  if (!unreachable) onNpm = integrity !== undefined;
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
  if (issues.length) return refused(listing, issues);
  const text = `${JSON.stringify(listing, null, 2)}\n`;
  const located = await entriesOf(listing, text, locate, typedFile);
  return result(listing, located.issues, {
    entries: located.entries,
    // The id the marketplace is asked to take; kept in the folder once it did.
    write: newId
      ? { file: path.join(folder.directory, listingFile), value: { id: newId, ...folder.typed } }
      : undefined,
  });
}

/**
 * Hands one version in to a marketplace as a draft: a plugin package's (`marketplace/` folder,
 * `package.json`, npm), an app's as a starter (the files Git tracks, packed into one archive) or
 * a complete version folder's. Answers a result object and never prints; `log` receives progress
 * lines. `prompt` (`{ text(question, fallback), confirm(question) }`) is given only in a
 * terminal: without it nothing is asked, the proposed item id is taken and a draft is submitted
 * only with `submit`. `dryRun` reads and sends nothing to the marketplace; for a project it also
 * answers `check`, the page check's `{ standard, ready, findings }` (the list of
 * `bitakit marketplace check`, which also names each fix). A draft is taken whatever that list
 * says: it never changes `ok` or a hand-in.
 *
 * An app is handed in as a starter when its `marketplace/listing.json` says
 * `"kind": "bitakit.starter"`, with `starter`, or after a yes in a terminal; the first hand-in
 * the marketplace takes writes the kind and the item id into that file.
 *
 * An item has one page beside its versions. A version that is published already is not handed in
 * again: only the folder's page is, when it changed (`change: 'page'`), or nothing
 * (`change: 'none'`). When the page was edited on the website and the folder's changed too, a
 * person decides: `page` is `'folder'` (the folder's page replaces the website's) or `'site'`
 * (the website's stays), asked in a terminal and an issue elsewhere.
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
  starter: asStarter = false,
  page: pageChoice,
  marketplace,
  env = process.env,
  prompt,
  log = () => {},
  fetch: request = fetch,
  run = runCommand,
  wait = delay,
} = {}) {
  const site = marketplaceAddress(marketplace || env[urlVariable] || defaultMarketplaceUrl);
  if (pageChoice !== undefined && !pageChoices.includes(pageChoice))
    throw new Error(`--page takes "folder" or "site", not "${pageChoice}".`);
  const target = path.resolve(cwd, folder ?? '.');
  const isDirectory = await stat(target).then(
    (found) => found.isDirectory(),
    () => false,
  );
  if (!isDirectory) throw new Error(`${folder ?? target} is not a folder. ${usage}`);
  const here = await readJsonObject(path.join(target, listingFile));
  let project;
  let starter = false;
  if (isComplete(here)) {
    if (asStarter)
      throw new Error('--starter packs an app; this folder already holds a complete version.');
  } else {
    // Only "no package at all" becomes the usage hint; a broken package.json says so itself.
    project = await findProject(target).catch((error) => {
      if (/^No package\.json found/.test(error.message)) return undefined;
      throw error;
    });
    if (!project) throw new Error(usage);
    starter = project.kind !== 'plugin';
    if (!starter && asStarter)
      throw new Error('--starter hands in an app; this folder is a plugin package.');
    if (starter && !asStarter) {
      const typed = await readJsonObject(path.join(project.root, marketplaceFolder, listingFile));
      const agreed =
        typed?.kind === starterKind ||
        (prompt &&
          (await prompt.confirm(
            `${path.basename(project.root)} is an app, not a plugin package. Hand it in as a Starter: a complete app people create with one command?`,
          )));
      if (!agreed) throw new Error(starterUsage);
    }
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

  const context = { dryRun, client, prompt, env, request, run, wait, log };
  const source = !project
    ? await folderVersion(target, here)
    : starter
      ? await starterVersion(project, context)
      : await packageVersion(project, context);
  try {
    const result = await handIn(source, {
      site,
      cwd,
      dryRun,
      client,
      prompt,
      log,
      pageChoice,
      submit,
    });
    return dryRun && project ? { ...result, check: await dryRunCheck(project, source) } : result;
  } finally {
    // A starter's packed archive lives only as long as the hand-in.
    await source.cleanup?.();
  }
}

/**
 * The page check of what a dry run would hand in, as `{ standard, ready, findings }`: the same
 * findings `bitakit marketplace check` lists, for the page as it is on disk (nothing is written).
 * Loaded only here, so a hand-in reads no pictures.
 */
async function dryRunCheck(project, source) {
  const { pageCheck } = await import('./marketplace-check.mjs');
  const { standard, ready, findings } = await pageCheck({
    project,
    listing: source.listing,
    issues: source.issues,
    onNpm: source.onNpm,
  });
  return { standard, ready, findings };
}

/** Hands in what a folder gave (`source`): the checks, the uploads and the draft. */
async function handIn(source, { site, cwd, dryRun, client, prompt, log, pageChoice, submit }) {
  const { listing, hints } = source;
  // A starter names its files only once its archive is packed.
  if (source.locate) {
    const located = await entriesOf(listing, source.text, source.locate, source.source);
    source.entries = located.entries;
    source.issues.push(...located.issues);
  }
  const { entries } = source;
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
    ...(source.archive ? { archive: source.archive } : {}),
    wrote: [],
  };
  const failed = (issues, extra = {}) => ({ ...base, ...extra, ok: false, issues });
  if (source.issues.length) return failed(source.issues);
  if (dryRun) return { ...base, ok: true };

  // What this hand-in means for the item's page. A marketplace without item pages says nothing
  // and takes the version as before.
  const local = new Map(entries.map((entry) => [entry.path, entry]));
  const pageRecord = pageOf(listing);
  const state = await client.pageState(listing.id, listing.version);
  let plan;
  let digest;
  if (state) {
    digest = await pageDigest(pageRecord, (name) => local.get(name).file);
    plan = pagePlan({ state, digest, choice: pageChoice });
    if (plan.action === 'ask') {
      const pull =
        source.type === 'folder'
          ? ''
          : ` bitakit marketplace pull writes the website's page into ${marketplaceFolder}/ first.`;
      if (!prompt)
        return failed([
          {
            source: 'page',
            message: `The page of ${listing.id} was edited on the website, and this folder's page changed too. Run again with --page folder (the folder's page replaces the website's) or --page site (the website's page stays).${pull}`,
          },
        ]);
      const replace = await prompt.confirm(
        `The page of ${listing.id} was edited on the website, and this folder's page changed too. Replace the website's page with the folder's?`,
      );
      plan = pagePlan({ state, digest, choice: replace ? 'folder' : 'site' });
    }
    // The website's page stays: say so, and how the folder gets it.
    if (plan.edited && (plan.action === 'none' || plan.page?.mode === 'keep'))
      hints.push(
        `The page of ${listing.id} was edited on the website and stays as it is there.${
          source.type === 'folder'
            ? ''
            : ` bitakit marketplace pull writes it into ${marketplaceFolder}/.`
        }`,
      );
    if (plan.action === 'none') return { ...base, ok: true, change: 'none', files: [] };
  }
  // A published version never changes: only its item's page is handed in.
  const onlyPage = plan?.action === 'page';
  const change = onlyPage ? 'page' : 'version';
  const pageNames = namedFiles(pageRecord);
  const sent = onlyPage
    ? {
        ...base,
        change,
        files: pageNames.map((name) => ({ path: name, size: local.get(name).size })),
      }
    : { ...base, change };
  const stopped = (issues, extra = {}) => ({ ...sent, ...extra, ok: false, issues });

  log(
    onlyPage
      ? `Checking the page of ${listing.id} with ${site}`
      : `Checking ${listing.id} ${listing.version} with ${site}`,
  );
  const started = onlyPage
    ? await client.pageStart({
        text: JSON.stringify(pageRecord),
        files: sent.files,
        origin: 'folder',
        digest,
      })
    : await client.start(
        entries.map(({ path: file, size, text }) => ({
          path: file,
          size,
          ...(text === undefined ? {} : { text }),
        })),
        plan?.page,
      );
  if (Array.isArray(started.issues)) return stopped(started.issues);

  // The marketplace took the id, so it is kept: the team and the CI job publish the same item.
  const wrote = [];
  if (source.write) {
    await mkdir(path.dirname(source.write.file), { recursive: true });
    await writeFile(source.write.file, `${JSON.stringify(source.write.value, null, 2)}\n`);
    wrote.push(path.relative(cwd, source.write.file).split(path.sep).join('/'));
  }

  for (const upload of started.files ?? []) {
    const entry = local.get(upload.path);
    if (!entry?.file)
      throw new MarketplaceError(
        `The marketplace asked for ${upload.path}, which was not offered.`,
      );
    log(`Uploading ${upload.path} (${formatSize(entry.size)})`);
    await client.put(upload, entry.file);
  }
  const finished = onlyPage ? await client.pageFinish(started.id) : await client.finish(started.id);
  if (Array.isArray(finished.issues)) return stopped(finished.issues, { wrote });

  const draft = {
    id: finished.id,
    preview: onlyPage ? client.pagePreviewUrl(finished.id) : client.previewUrl(finished.id),
  };
  const done = { ...sent, wrote, draft };
  const wanted =
    submit ||
    (prompt
      ? await prompt.confirm(
          onlyPage
            ? `Submit the page of ${listing.id} for review now?`
            : `Submit ${listing.id} ${listing.version} for review now?`,
        )
      : false);
  if (!wanted) return { ...done, ok: true, status: 'draft' };
  try {
    const { status } = onlyPage
      ? await client.pageSubmit(finished.id)
      : await client.submit(finished.id);
    return {
      ...done,
      ok: true,
      status,
      // An official publisher's version or page is in the catalog at once, on its item page.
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
  const what = { package: 'npm package', starter: 'starter', folder: 'version folder' }[
    result.type
  ];
  lines.push(`${result.item} ${result.itemVersion} (${what}) → ${result.marketplace}`);
  if (result.files.length) {
    lines.push(
      '',
      result.dryRun ? 'Would hand in:' : result.change === 'page' ? "The page's files:" : 'Files:',
    );
    const width = Math.max(0, ...result.files.map((file) => file.path.length));
    for (const file of result.files)
      lines.push(`  ${file.path.padEnd(width)}  ${formatSize(file.size)}`);
  }
  if (result.archive?.files) {
    const { files, leftOut = [] } = result.archive;
    const total = files.reduce((sum, file) => sum + file.size, 0);
    const count = `${files.length} ${files.length === 1 ? 'file' : 'files'}, ${formatSize(total)}`;
    if (result.dryRun) {
      lines.push('', `In the archive (${count}):`);
      const width = Math.max(0, ...files.map((file) => file.path.length));
      for (const file of files)
        lines.push(`  ${file.path.padEnd(width)}  ${formatSize(file.size)}`);
    } else lines.push('', `The archive holds ${count}; --dry-run lists them.`);
    if (leftOut.length) lines.push('', 'Never part of a starter:', ...indent(leftOut));
  }
  if (result.dryRun) lines.push('', 'listing.json:', JSON.stringify(result.listing, null, 2));
  if (result.ignored.length)
    lines.push('', 'Not part of the page (no role in the folder):', ...indent(result.ignored));
  if (result.hints.length) lines.push('', 'Hints:', ...indent(result.hints));
  if (result.check) lines.push('', ...checkLines(result));
  if (result.wrote.length) lines.push('', 'Wrote (commit it):', ...indent(result.wrote));
  if (result.issues?.length) {
    lines.push('', result.draft ? 'Not submitted:' : 'To fix:');
    for (const issue of result.issues)
      lines.push(`  - ${issue.source ? `${issue.source}: ` : ''}${issue.message}`);
  }
  if (result.draft) {
    const page = result.change === 'page';
    const state = {
      draft: `${page ? 'Page change saved as a draft' : 'Draft saved'}. Only members of your publisher see it:`,
      submitted: `${page ? 'Page change submitted' : 'Submitted'} for review. Follow it here:`,
      approved: page ? 'Page published:' : 'Published:',
    }[result.status];
    lines.push('', state ?? 'Draft:', `  ${result.page ?? result.draft.preview}`);
    if (result.status === 'draft' && result.ok)
      lines.push('', 'Submit it on that page, or run this command again with --submit.');
  } else if (result.change === 'none')
    lines.push(
      '',
      `Nothing to hand in: ${result.item} ${result.itemVersion} is published, and its page stays as it is.`,
    );
  else if (result.dryRun && result.ok) lines.push('', 'Nothing was sent (--dry-run).');
  return lines;
}

const indent = (values) => values.map((value) => `  - ${value}`);

/**
 * A dry run's page check as a short block: what stands between the page and the standard, by
 * name. Errors the issues say already are not repeated; tips, notes and every fix are in
 * `bitakit marketplace check`.
 */
function checkLines({ check, issues = [] }) {
  const said = new Set(
    issues.map((issue) => `${issue.source ? `${issue.source}: ` : ''}${issue.message}`),
  );
  const open = check.findings.filter(
    (finding) =>
      finding.level === 'standard' || (finding.level === 'error' && !said.has(finding.message)),
  );
  const title = `Page check (standard ${check.standard})`;
  if (!open.length)
    return [
      check.ready
        ? `${title}: the page meets the standard.`
        : `${title}: nothing beside the issues to fix.`,
    ];
  const errors = open.filter((finding) => finding.level === 'error').length;
  const below = open.length - errors;
  const counts = [
    ...(errors ? [`${errors} ${errors === 1 ? 'error' : 'errors'} a marketplace refuses`] : []),
    ...(below
      ? [
          `${below} ${below === 1 ? 'finding' : 'findings'} below the standard (a draft is accepted with them)`,
        ]
      : []),
  ];
  return [
    `${title}: ${counts.join(', ')}.`,
    ...open.map((finding) => `  ${finding.name}  ${finding.message}`),
    '  Run npx bitakit marketplace check for the fixes.',
  ];
}
