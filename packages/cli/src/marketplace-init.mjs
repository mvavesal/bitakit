import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describePermissions } from '@bitakit/discovery';
import {
  fillGeneratedBlocks,
  listingSkeleton,
  pageOutline,
  pictureSets,
  planShots,
  shotsFileSchema,
  shotsSkeleton,
} from '@bitakit/marketplace-format';
import { writeAppDevelopmentSkills, writePublishingSkills } from './agent-skill.mjs';
import { addJsonMembers, writeMcpConfig } from './mcp-config.mjs';
import { projectProvides, projectSort } from './plugin-provides.mjs';
import { exists, findProject } from './project.mjs';
import {
  listingFile,
  marketplaceFolder,
  readMarketplaceFolder,
  shotsFile,
  slugOf,
} from './publish-listing.mjs';
import { titleOf } from './templates.mjs';

// `bitakit marketplace init`: the start of an item's marketplace page. It writes the skeleton the
// page standard describes (`@bitakit/marketplace-format` holds the outline, the scene list's
// shape and the generated tables), the two agent skills and the marketplace's MCP address, into
// a plugin package or an app that is handed in as a starter. The package generator calls the
// same function, so a new package and an existing one that joins later get the same files.

/** The page's package scripts: short names for the two commands a page is built with. */
export const pageScripts = Object.freeze({
  shots: 'bitakit marketplace shots',
  'page:check': 'bitakit marketplace check',
});

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const missing = (error) => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
  throw error;
};

/**
 * Starts the marketplace page of the project around `cwd`: a plugin package, or an app (handed
 * in as a starter). It writes only what is missing:
 *
 * - `marketplace/listing.json` with the title and the summary (`title` and `summary` override
 *   what `bitakit.title`, the package name and the package's `description` say);
 * - `marketplace/README.md`, the page outline with the generated tables filled from the source;
 * - `marketplace/shots.json`, the scene list with the package's main page and its settings page
 *   (an app's home), and `marketplace/screenshots/.gitkeep` while the folder is empty;
 * - the app and the publishing skill for coding agents, and the marketplace's MCP server in
 *   `.mcp.json` (other servers and an existing entry stay);
 * - the scripts `shots` and `page:check` in `package.json` (a script of that name stays).
 *
 * A file that exists is never replaced. Two things are refreshed in place: the generated tables
 * between the markers of an existing page text, and, with `update`, skill copies nobody edited
 * (as `bitakit init --update-agent-files` does for the app skill).
 *
 * Returns `{ version: 1, ok, sort, created, updated, kept, next, problems }`: paths relative to
 * the project root, `next` the commands to run now, `problems` what could not be added (a
 * `.mcp.json` or `scripts` that is not a JSON object); `ok` is false when there is one. Everything
 * is read before anything is written, so an unreadable `marketplace/listing.json` rejects with
 * nothing changed. Never prints; `log` receives one line per file.
 */
export async function initMarketplacePage({
  cwd = process.cwd(),
  update = false,
  title,
  summary,
  log,
} = {}) {
  const project = await findProject(cwd);
  const { root, manifest } = project;
  const plugin = project.kind === 'plugin';
  const provides = plugin ? await projectProvides(project) : undefined;
  const sort = await projectSort(project, provides);
  const folder = await readMarketplaceFolder(root);
  const at = (file) => `${marketplaceFolder}/${file}`;

  const metadata = manifest.bitakit ?? manifest.foundation ?? {};
  // The title a listing shows: what its file says, else what `bitakit publish` would read.
  const itemTitle =
    text(folder.typed.title) ??
    text(title) ??
    text(metadata.title) ??
    titleOf(plugin ? project.pluginId : slugOf(manifest.name ?? path.basename(root)));

  // The scene list: the existing one, else a first one from the package's own pages.
  const shotsText = await readFile(path.join(folder.directory, shotsFile), 'utf8').catch(missing);
  const skeleton = shotsSkeleton(
    plugin
      ? {
          pluginId: project.pluginId,
          pages: provides.pages.map((page) => page.path),
          settings: provides.settingsPage,
        }
      : { pluginId: '', pages: ['/'] },
  );
  const scenes = sceneList(shotsText === undefined ? skeleton : shotsText);
  const firstShot = scenes && planShots(scenes, { sort }).shots[0];

  const created = [];
  const updated = [];
  const kept = [];
  const problems = [];
  const lists = { created, updated, kept };
  const note = (state, file) => {
    lists[state].push(file);
    log?.(`${state} ${file}`);
  };
  const write = async (state, file, content) => {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    note(state, file);
  };

  if (await exists(path.join(folder.directory, listingFile))) note('kept', at(listingFile));
  else
    await write(
      'created',
      at(listingFile),
      `${JSON.stringify(
        listingSkeleton({
          title: itemTitle,
          summary: text(summary) ?? text(manifest.description),
        }),
        null,
        2,
      )}\n`,
    );

  // The page text: only the folder's own counts; the package's README is another document.
  const readme = folder.media.readme;
  const ownReadme =
    readme && path.dirname(folder.files.get(readme)) === folder.directory ? readme : undefined;
  if (ownReadme) {
    const current = await readFile(folder.files.get(ownReadme), 'utf8');
    const filled = provides ? fillGeneratedBlocks(current, provides) : { changed: false };
    if (filled.changed) await write('updated', at(ownReadme), filled.text);
    else note('kept', at(ownReadme));
  } else {
    const outline = pageOutline({
      title: itemTitle,
      // The first picture: one that is there already, else the first the scene list will make.
      picture: folder.media.images[0] ?? firstShot?.file,
      caption: folder.media.images[0] ? undefined : firstShot?.caption,
      setup: Array.isArray(folder.typed.needs?.setup) && folder.typed.needs.setup.length > 0,
      settings: Boolean(provides && (provides.settings.length || provides.configs.length)),
      permissions: plugin && (await declaresPermissions(project)),
    });
    await write(
      'created',
      at('README.md'),
      provides ? fillGeneratedBlocks(outline, provides).text : outline,
    );
  }

  if (shotsText === undefined)
    await write('created', at(shotsFile), `${JSON.stringify(skeleton, null, 2)}\n`);
  else note('kept', at(shotsFile));

  // Keeps the pictures' folder in Git until the first picture is there.
  const pictures = (await readdir(path.join(folder.directory, 'screenshots')).catch(missing)) ?? [];
  if (pictures.includes('.gitkeep')) note('kept', at('screenshots/.gitkeep'));
  else if (!pictures.length) await write('created', at('screenshots/.gitkeep'), '');

  const skills = [
    ...(await writeAppDevelopmentSkills(root, { update })),
    ...(await writePublishingSkills(root, { update })),
  ];
  for (const skill of skills)
    note(
      skill.change === 'installed' ? 'created' : skill.change ? 'updated' : 'kept',
      path.relative(root, skill.file).split(path.sep).join('/'),
    );

  const mcp = await writeMcpConfig(root);
  note(mcp.state, mcp.file);
  if (mcp.problem) problems.push(mcp.problem);

  const manifestFile = path.join(root, 'package.json');
  const manifestText = await readFile(manifestFile, 'utf8');
  const withScripts = addJsonMembers(manifestText, ['scripts'], pageScripts);
  if (withScripts === undefined) {
    note('kept', 'package.json');
    problems.push(
      `"scripts" in package.json is not an object, so the page's scripts were not added: ${Object.entries(
        pageScripts,
      )
        .map(([name, command]) => `"${name}": "${command}"`)
        .join(', ')}.`,
    );
  } else if (withScripts === manifestText) note('kept', 'package.json');
  else await write('updated', 'package.json', withScripts);

  return {
    version: 1,
    ok: problems.length === 0,
    sort,
    created,
    updated,
    kept,
    next: [
      // An item without a screen needs no picture; with a scene it still gets one.
      ...(pictureSets[sort].requires.pictures || scenes?.scenes.length
        ? ['npx bitakit marketplace shots']
        : []),
      'npx bitakit marketplace check',
      // An app is handed in as a starter; the dry run sends nothing either way.
      `npx bitakit publish${plugin ? '' : ' --starter'} --dry-run`,
      ...(skills.some((skill) => !skill.change && skill.state === 'outdated')
        ? ['npx bitakit marketplace init --update']
        : []),
    ],
    problems,
  };
}

/**
 * A scene list as the page standard reads it, from a skeleton or a file's text. Undefined when
 * the text is not a scene list: `bitakit marketplace shots` reports that, not this command.
 */
function sceneList(source) {
  let value = source;
  if (typeof source === 'string')
    try {
      value = JSON.parse(source);
    } catch {
      return undefined;
    }
  const parsed = shotsFileSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Whether a plugin package declares permissions of its own (`src/permissions.ts`): its page then
 * has a "Permissions" section. A declaration that is not written as a literal counts as one.
 */
async function declaresPermissions(project) {
  const file = path.join(project.moduleRoot, 'permissions.ts');
  if (!(await exists(file))) return false;
  const declared = await describePermissions(file).catch(() => null);
  return declared === null || Object.keys(declared).length > 0;
}

/** The result of `initMarketplacePage` as lines for a terminal. */
export function formatInit(result) {
  const lines = [`Marketplace page · ${pictureSets[result.sort].label}`];
  const list = (heading, values) => {
    if (values.length) lines.push('', heading, ...values.map((value) => `  - ${value}`));
  };
  list('Created:', result.created);
  list('Updated:', result.updated);
  list('Kept as they are:', result.kept);
  list('To fix:', result.problems ?? []);
  const own = [
    [`${marketplaceFolder}/${listingFile}`, 'the summary'],
    [`${marketplaceFolder}/README.md`, 'the page text (its notes say what each section holds)'],
  ].filter(([file]) => result.created.includes(file));
  if (own.length)
    lines.push(
      '',
      `Now write ${own.map(([file, what]) => `${what} in ${file}`).join(' and ')}.`,
      ...(result.created.includes(`${marketplaceFolder}/README.md`)
        ? ['The tables between the bitakit markers are generated; this command refreshes them.']
        : []),
    );
  if (result.next.length) lines.push('', 'Next:', ...result.next.map((command) => `  ${command}`));
  return lines;
}
