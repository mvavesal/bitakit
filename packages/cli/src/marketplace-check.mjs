import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { imageSizeFromFile } from 'image-size/fromFile';
import {
  checkItemPage,
  fillGeneratedBlocks,
  itemSortOf,
  packagePermissions,
  pictureSets,
} from '@bitakit/marketplace-format';
import { projectRecords, projectSort } from './plugin-provides.mjs';
import { exists, findProject } from './project.mjs';
import { entriesOf, npmIntegrity } from './publish.mjs';
import {
  completeListing,
  insideFolder,
  listingFile,
  marketplaceFolder,
  readMarketplaceFolder,
  slugOf,
} from './publish-listing.mjs';
import { appName, completeStarter } from './publish-starter.mjs';
import { starterKind } from './starter-archive.mjs';

// `bitakit marketplace check`: what an item page still lacks, as findings with stable names. The
// rules (sizes, limits, finding names and their fixes) are `checkItemPage`'s in
// `@bitakit/marketplace-format`, which a marketplace's website and its MCP server apply too. This
// module only gathers the facts that function reads, the way `bitakit publish` reads a project:
// the candidate listing, the page files' pixel sizes, the page text and what the source offers.
// It asks npm whether the version is published and sends nothing to a marketplace.

const typedFile = `${marketplaceFolder}/${listingFile}`;

/**
 * An app that is checked as a starter: one whose `marketplace/listing.json` says so (as
 * `bitakit publish --starter` writes it) or that has an app framework. Any other project without
 * a `bitakit.plugin` entry is a package apps cannot discover (the finding `not-a-plugin`).
 */
const isStarter = (project, typed) =>
  project.kind !== 'plugin' && (typed.kind === starterKind || project.framework !== undefined);

/**
 * What a plugin package's source says, read statically (no build needed): `provides`, the record
 * of what it offers (for the sort and the generated tables), and `permissions`, a listing's
 * `permissions` as a marketplace reads them from the built package. A source that cannot be read
 * is an issue, and the facts stay unknown; a package without a source folder has none.
 */
async function sourceFacts(project) {
  if (project.kind !== 'plugin') return { issues: [] };
  try {
    const { provides, permissions } = await projectRecords(project);
    const read = packagePermissions(permissions);
    return 'error' in read
      ? { provides, issues: [{ source: 'src', message: read.error }] }
      : { provides, permissions: read.permissions, issues: [] };
  } catch (error) {
    if (error.code === 'ENOENT') return { issues: [] };
    return { issues: [{ source: 'src', message: error.message }] };
  }
}

/** The pixel size and the bytes of one page file; a file that is no readable picture has only bytes. */
async function measure(file) {
  const bytes = await stat(file).then(
    (found) => (found.isFile() ? found.size : undefined),
    () => undefined,
  );
  if (bytes === undefined) return undefined;
  const size = await imageSizeFromFile(file).catch(() => undefined);
  return {
    ...(size?.width && size.height ? { width: size.width, height: size.height } : {}),
    bytes,
  };
}

/**
 * The page check of one candidate listing of a project: gathers what `checkItemPage` reads beside
 * the listing (the sort, the pictures' pixel sizes and bytes, the page text, the package's facts,
 * the permissions its source adds) and answers `{ standard, sort, ready, findings, wrote }`, each
 * finding as `{ name, level, message, fix, files }`. `bitakit marketplace check` and
 * `bitakit publish --dry-run` share it, so both show the same list.
 *
 * `listing` and `issues` are what `publish` made of the project (`completeListing`,
 * `completeStarter`, a named file that is missing); `onNpm` whether npm has this version, left out
 * when it was not asked. Fields a hand-in fills later are pending, not errors: the item id while
 * `marketplace/listing.json` has none, npm's integrity while it is unknown, a starter's archive
 * while it is not packed.
 *
 * With `fill` the generated tables of the page text are written first, between their markers
 * only and only into a text of the `marketplace/` folder that has them; `wrote` then names the
 * file (relative to `cwd`) when its content changed. Without it nothing is written.
 */
export async function pageCheck({
  project,
  listing,
  issues = [],
  onNpm,
  fill = false,
  cwd = project.root,
  folder,
  log = () => {},
}) {
  const page = folder ?? (await readMarketplaceFolder(project.root));
  const starter = listing.kind === starterKind;
  const facts = await sourceFacts(project);
  const sort =
    starter || facts.provides ? await projectSort(project, facts.provides) : itemSortOf({});
  const locate = (name) =>
    typeof name === 'string' && insideFolder(name)
      ? (page.files.get(name) ?? path.join(page.directory, name))
      : undefined;

  // The listing as it would be handed in, without what is not known yet.
  const { artifact, ...rest } = listing;
  const packed = artifact?.type !== 'file' || artifact.sha256 !== undefined;
  const candidate = {
    ...(packed ? listing : rest),
    // A marketplace reads a package's permissions from its build; the source says the same.
    ...(artifact?.type === 'npm' && listing.permissions === undefined && facts.permissions
      ? { permissions: facts.permissions }
      : {}),
  };
  const pending = [
    ...(page.typed.id === undefined ? ['id'] : []),
    ...(artifact?.type === 'npm' && artifact.integrity === undefined ? ['integrity'] : []),
    ...(starter && candidate.artifact === undefined ? ['artifact'] : []),
  ];

  const files = {};
  const pictures = [
    listing.icon,
    listing.cover,
    ...(Array.isArray(listing.images) ? listing.images : []),
  ];
  for (const name of new Set(pictures)) {
    const file = locate(name);
    const measured = file ? await measure(file) : undefined;
    if (measured) files[name] = measured;
  }

  // The page text: a page without one is an empty text; a named file that is missing is an issue.
  const wrote = [];
  let text = listing.readme === undefined ? { content: '' } : undefined;
  const textFile = locate(listing.readme);
  let content = textFile ? await readFile(textFile, 'utf8').catch(() => undefined) : undefined;
  if (content !== undefined) {
    const own = !path.relative(page.directory, textFile).startsWith('..');
    if (fill && own && facts.provides) {
      const filled = fillGeneratedBlocks(content, facts.provides);
      if (filled.changed) {
        await writeFile(textFile, filled.text);
        content = filled.text;
        wrote.push(path.relative(cwd, textFile).split(path.sep).join('/'));
        log(`Filled the generated tables of ${wrote.at(-1)}`);
      }
    }
    text = { content, packageReadme: !own };
  }

  // What package.json says applies to an npm package; a starter is an app and has none of it.
  const { root, manifest } = project;
  const packageFacts = starter
    ? undefined
    : {
        ...(typeof manifest.name === 'string' ? { name: manifest.name } : {}),
        plugin: project.kind === 'plugin',
        agentsGuide:
          (await exists(path.join(root, 'AGENTS.md'))) &&
          (!Array.isArray(manifest.files) || manifest.files.includes('AGENTS.md')),
        keywords: Array.isArray(manifest.keywords)
          ? manifest.keywords.filter((entry) => typeof entry === 'string' && entry)
          : [],
        repository: Boolean(manifest.repository),
      };

  const check = checkItemPage({
    listing: candidate,
    sort,
    pending,
    files,
    ...(text ? { text } : {}),
    ...(packageFacts ? { package: packageFacts } : {}),
    ...(onNpm === undefined ? {} : { onNpm }),
    issues: [...issues, ...facts.issues],
  });
  return {
    standard: check.standard,
    sort: check.sort,
    ready: check.ready,
    findings: check.findings.map(({ name, level, message, fix, files: about }) => ({
      name,
      level,
      message,
      fix,
      files: [...(about ?? [])],
    })),
    wrote,
  };
}

/**
 * Checks the marketplace page of the project around `cwd` against the page standard: a plugin
 * package's, or an app's as a starter. Reads `marketplace/`, `package.json` and the source the
 * way `bitakit publish` does, measures the page's pictures and, unless `offline`, asks npm
 * whether this version is published (an unreachable npm leaves that unknown and is said through
 * `log`). Refreshes the generated tables of `marketplace/README.md` between their markers.
 *
 * Answers `{ version: 1, item, itemVersion, sort, standard, ready, findings, wrote }` and never
 * prints; `ready` is true when no error and no standard finding is left. Nothing is sent to a
 * marketplace and no key is read. Throws only when `cwd` is in no project or a file of the page
 * is not valid JSON; everything a developer fixes on the page is a finding.
 */
export async function checkMarketplacePage({
  cwd = process.cwd(),
  offline = false,
  log = () => {},
  env = process.env,
  fetch: request = fetch,
} = {}) {
  const project = await findProject(cwd);
  const { root, manifest } = project;
  const folder = await readMarketplaceFolder(root);
  const starter = isStarter(project, folder.typed);
  const name = starter
    ? appName(project)
    : (manifest.name ?? project.pluginId ?? path.basename(root));
  const id = `<publisher>/${slugOf(name)}`;
  const complete = (integrity) =>
    starter
      ? completeStarter({ typed: folder.typed, manifest, name, media: folder.media, id })
      : completeListing({
          typed: folder.typed,
          manifest,
          metadata: project.metadata ?? manifest.bitakit ?? {},
          pluginId: project.pluginId,
          media: folder.media,
          id,
          integrity,
        });

  // As publish: what the project itself gets wrong is said before npm is asked.
  let { listing, issues } = complete(undefined);
  let onNpm;
  if (!starter && !offline && !issues.length) {
    const version = `${manifest.name}@${manifest.version}`;
    log(`Asking npm for ${version}`);
    try {
      const integrity = await npmIntegrity(manifest.name, manifest.version, {
        env,
        fetch: request,
      });
      onNpm = integrity !== undefined;
      if (integrity) ({ listing, issues } = complete(integrity));
    } catch (error) {
      log(`${error.message} Whether ${version} is on npm stays unknown.`);
    }
  }
  // A starter's archive is packed when it is handed in; until then the listing names none.
  if (starter) {
    const { artifact: _unpacked, ...unpacked } = listing;
    listing = unpacked;
  }
  const located = await entriesOf(
    listing,
    '',
    (file) => folder.files.get(file) ?? path.join(folder.directory, file),
    typedFile,
  );
  const check = await pageCheck({
    project,
    listing,
    issues: [...issues, ...located.issues],
    onNpm,
    fill: true,
    cwd,
    folder,
    log,
  });
  return {
    version: 1,
    item: listing.id,
    itemVersion: listing.version,
    sort: check.sort,
    standard: check.standard,
    ready: check.ready,
    findings: check.findings,
    wrote: check.wrote,
  };
}

const levels = [
  ['error', 'Errors (a marketplace refuses the hand-in)'],
  ['standard', 'Standard (what a good page still lacks)'],
  ['tip', 'Tips'],
  ['note', 'Notes'],
];
const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The result of `checkMarketplacePage` as lines for a terminal. */
export function formatCheck(result) {
  const lines = [
    `${[result.item, result.itemVersion].filter(Boolean).join(' ')} (${pictureSets[result.sort]?.label ?? result.sort}), page standard ${result.standard}`,
  ];
  for (const [level, title] of levels) {
    const found = result.findings.filter((finding) => finding.level === level);
    if (!found.length) continue;
    lines.push('', `${title}:`);
    for (const finding of found)
      lines.push(`  ${finding.name}  ${finding.message}`, `    fix: ${finding.fix}`);
  }
  if (result.wrote.length)
    lines.push('', 'Wrote (commit it):', ...result.wrote.map((file) => `  - ${file}`));
  const errors = result.findings.filter((finding) => finding.level === 'error').length;
  const standard = result.findings.filter((finding) => finding.level === 'standard').length;
  const left = [
    ...(errors ? [counted(errors, 'error')] : []),
    ...(standard ? [counted(standard, 'standard finding')] : []),
  ].join(' and ');
  lines.push(
    '',
    result.ready
      ? 'Ready: the page meets the standard. Next: npx bitakit publish --dry-run'
      : `Not ready: ${left} ${errors + standard === 1 ? 'remains' : 'remain'}. Fix by name, then run npx bitakit marketplace check again.`,
  );
  return lines;
}
