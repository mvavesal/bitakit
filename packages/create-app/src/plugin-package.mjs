import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  appDevelopmentSkillPaths,
  contributionKinds,
  findProject,
  initMarketplacePage,
  packagePluginId,
  pluginFiles,
  projectProvides,
  publishingSkillPaths,
  skillFile,
  themeFile,
  titleOf,
} from '@bitakit/cli';
import { copySkillsCommand } from '@bitakit/marketplace-format';
import {
  bitakitRange,
  packageRange,
  playwrightVersion,
  writeProjectFiles,
} from './project-files.mjs';
import { useLocalPackages } from './create-app.mjs';

/**
 * What a new plugin package ships (`--plugin [sort]`), named like the marketplace sort its page
 * gets: a feature (services, actions, a page), a theme for Settings → Themes, or an agent skill.
 */
export const pluginSorts = ['feature', 'theme', 'skill'];

/** The source a new package of each sort starts with, in `src/`. */
const sortFiles = {
  feature: (id) => pluginFiles(id),
  theme: (id) => ({ [`themes/${id}.json`]: themeFile(id) }),
  skill: (id) => ({ [`skills/${id}/SKILL.md`]: skillFile(id) }),
};

/**
 * A standalone plugin package and the start of its marketplace page (`marketplace/`, the two
 * agent skills and the marketplace's MCP address), written by the same function as
 * `bitakit marketplace init`. What else it holds follows `plan.sort`:
 *
 * - `feature` (the default): the same folders as a plugin inside an app with a sample feature, a
 *   headless test and a playground app (an npm workspace) that discovers the package source
 *   with hot reload and starts with sample data;
 * - `theme`: one theme file, `src/themes/<id>.json`, and the playground, where Settings → Themes
 *   offers it (the page's pictures are taken there);
 * - `skill`: one agent skill, `src/skills/<id>/SKILL.md`, and no playground: a skill has no
 *   screen, and its page needs no pictures.
 *
 * The theme and the skill are named like the plugin ID; neither package has sample code.
 */
export async function createPluginPackage(plan, { run, createApp, packagesDir }) {
  const id = plan.pluginId ?? packagePluginId(plan.name);
  const title = titleOf(id);
  const sort = plan.sort ?? 'feature';
  const feature = sort === 'feature';
  // A skill has no screen, so its package has no app to try it in.
  const withPlayground = sort !== 'skill';
  await mkdir(plan.target, { recursive: true });
  const manifest = {
    name: plan.name,
    version: '0.1.0',
    // Without --summary this stays the placeholder the page check names (`summary-default`).
    description: plan.summary ?? `${title} plugin for BitaKit apps.`,
    keywords: [...new Set(['bitakit', 'bitakit-plugin', id])],
    // Addresses are written only when they were given; none is made up.
    ...(plan.homepage ? { homepage: plan.homepage } : {}),
    ...(plan.repository ? { repository: plan.repository } : {}),
    type: 'module',
    exports: {
      './package.json': './package.json',
      './plugin': { types: './dist/plugin.d.ts', default: './dist/plugin.js' },
    },
    // AGENTS.md ships too: an agent building an app reads it in node_modules.
    files: ['dist', 'README.md', 'AGENTS.md', 'CLAUDE.md'],
    // Apps that install this package discover the plugin through this entry.
    bitakit: { plugin: './plugin', id, title },
    // npm publishes a scoped package privately unless told otherwise.
    ...(plan.name.startsWith('@') ? { publishConfig: { access: 'public' } } : {}),
    ...(withPlayground ? { workspaces: ['playground'] } : {}),
    scripts: {
      ...(withPlayground ? { dev: 'npm run dev --workspace playground' } : {}),
      build: 'bitakit build',
      typecheck: 'bitakit build --check',
      ...(feature ? { test: 'node --test tests/*.test.ts' } : {}),
      prepublishOnly: 'bitakit build',
    },
    // A theme or a skill has no code of its own: only the generated entry imports Core.
    peerDependencies: {
      '@bitakit/core': bitakitRange,
      ...(feature ? { '@bitakit/ui': bitakitRange, react: '^19.0.0' } : {}),
    },
    // React is added below with the playground's exact version, so both share one copy.
    devDependencies: {
      '@bitakit/cli': packageRange('cli'),
      '@bitakit/core': packageRange('core'),
      '@bitakit/discovery': packageRange('discovery'),
      ...(feature ? { '@bitakit/ui': bitakitRange, '@types/react': '^19' } : {}),
      // The browser `bitakit marketplace shots` takes the page's pictures with.
      ...(withPlayground ? { playwright: playwrightVersion } : {}),
      typescript: '^5',
    },
    license: 'MIT',
  };
  await writeProjectFiles(plan.target, {
    'package.json': JSON.stringify(manifest, null, 2) + '\n',
    'tsconfig.json':
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'Bundler',
            jsx: 'react-jsx',
            strict: true,
            skipLibCheck: true,
            declaration: true,
            verbatimModuleSyntax: true,
            rootDir: 'src',
            outDir: 'dist',
          },
          // .bitakit/plugin.d.ts types services, actions and events; bitakit build generates it.
          include: ['src', '.bitakit/plugin.d.ts'],
        },
        null,
        2,
      ) + '\n',
    '.gitignore': 'node_modules/\ndist/\n.bitakit/\n.next/\n*.tgz\n',
    'README.md': pluginReadme(plan, id, title, sort),
    'CLAUDE.md': '@AGENTS.md\n',
  });
  // Only a feature has behavior to test headlessly; `bitakit build` checks a theme or a skill.
  if (feature)
    await writeProjectFiles(plan.target, {
      [`tests/${id}.test.ts`]: `import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPlugin } from '@bitakit/core/testing';

// Runs the plugin headlessly in Node: services, events and actions, without a browser.
test('adding an entry updates the store, emits an event and enables Clear all', async () => {
  const plugin = await mountPlugin('src');
  try {
    assert.equal(plugin.actions.get('${id}.clear')?.enabled, false);
    await plugin.execute('add', 'First entry');
    const entries = (plugin.services as any)[${JSON.stringify(id)}].list.state.get().entries;
    assert.deepEqual(entries.map((entry: { title: string }) => entry.title), ['First entry']);
    assert.ok(plugin.events.recorded.some((event) => event.type === '${id}.changed'));
    assert.equal(plugin.actions.get('${id}.clear')?.enabled, true);
  } finally {
    await plugin.stop();
  }
});
`,
    });
  await writeProjectFiles(path.join(plan.target, 'src'), sortFiles[sort](id));
  // The guide lists what the package offers as its source says it, not as this file remembers it.
  const provides = await projectProvides(await findProject(plan.target));
  await writeProjectFiles(plan.target, {
    'AGENTS.md': pluginAgentGuide(plan, id, title, provides, sort),
  });
  // The page skeleton, both skills, .mcp.json and the page's scripts: one function for a new
  // package and for an existing one that joins later, so the two never differ.
  const page = await initMarketplacePage({ cwd: plan.target, summary: plan.summary });
  if (!page.ok) throw new Error(page.problems.join('\n'));
  if (withPlayground) await addPlayground(plan, { id, sort, run, createApp });
  if (packagesDir) {
    await useLocalPackages(plan.target, packagesDir);
    if (withPlayground) {
      const playground = path.join(plan.target, 'playground');
      await useLocalPackages(playground, packagesDir);
      // npm reads overrides from the workspace root only.
      const file = path.join(playground, 'package.json');
      const { overrides, ...rest } = JSON.parse(await readFile(file, 'utf8'));
      await writeFile(file, JSON.stringify(rest, null, 2) + '\n');
    }
  }
  if (plan.install) await run('npm', ['install'], plan.target);
  return plan.target;
}

/**
 * The playground app (an npm workspace) beside the package, sharing one React with it: the
 * package develops against the playground's version.
 */
async function addPlayground(plan, { id, sort, run, createApp }) {
  const playground = path.join(plan.target, 'playground');
  await createApp(
    { ...plan, type: 'app', target: playground, name: 'playground', sample: false, install: false },
    { run, install: false },
  );
  await configurePlayground(plan, playground, id, sort);
  const rootFile = path.join(plan.target, 'package.json');
  const root = JSON.parse(await readFile(rootFile, 'utf8'));
  const { dependencies = {} } = JSON.parse(
    await readFile(path.join(playground, 'package.json'), 'utf8'),
  );
  for (const name of ['react', 'react-dom'])
    if (dependencies[name]) root.devDependencies[name] = dependencies[name];
  await writeFile(rootFile, JSON.stringify(root, null, 2) + '\n');
}

/**
 * The playground shows the Inspector and discovers the package source with hot reload. For a
 * feature it seeds the plugin's service at start, so its page is never empty in the browser or
 * in a picture; a theme needs no data, since Settings → Themes shows it.
 */
async function configurePlayground(plan, playground, id, sort) {
  const file = path.join(playground, 'package.json');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  manifest.name = `${plan.name}-playground`;
  manifest.private = true;
  manifest.dependencies['@bitakit/devtools'] = bitakitRange;
  const inspector = `import { Inspector } from '@bitakit/devtools';`;
  await writeProjectFiles(playground, {
    'package.json': JSON.stringify(manifest, null, 2) + '\n',
    ...(sort === 'feature' ? { 'src/setup.ts': sampleSetup(id) } : {}),
    'bitakit.config.ts': `import { defineBitaKit } from '@bitakit/discovery';

// Discover the plugin straight from ../src, so edits reload instantly.
export default defineBitaKit({ plugins: { include: { ${JSON.stringify(id)}: '../src' } } });
`,
    ...(plan.framework === 'tanstack'
      ? {
          'src/routes/_app.index.tsx': `import { createFileRoute } from '@tanstack/react-router';
${inspector}

export const Route = createFileRoute('/_app/')({ component: () => <Inspector plugin="${id}" /> });
`,
        }
      : {
          'src/app/(app)/page.tsx': `'use client';
${inspector}

export default function Home() {
  return <Inspector plugin="${id}" />;
}
`,
        }),
  });
}

/** The feature playground's `src/setup.ts`: sample data for the sample feature's list. */
const sampleSetup = (id) => `import type { Setup } from '@bitakit/core';

// Sample data: what the page shows in \`npm run dev\` and in the marketplace pictures
// (\`npm run shots\`), so it is never photographed empty. Keep it invented: no real names, mail
// addresses or keys. Change it together with ../src/services/list.ts; whatever a picture needs
// to show belongs here, not in a script.
const sampleEntries = ['Plan the first release', 'Write the page text', 'Take the pictures'];

const setup: Setup = ({ scope, services }) => {
  // Host-owned placement: the plugin also works without Shell.
  scope.slots.attach({ slot: 'shell.navigation', actionId: '${id}.open' }, { availability: 'wait' });
  const list = services[${JSON.stringify(id)}].list;
  if (list.state.get().entries.length === 0)
    list.state.set({ entries: sampleEntries.map((title, index) => ({ id: index + 1, title })) });
};
export default setup;
`;

function pluginReadme(plan, id, title, sort = 'feature') {
  const playgroundApp = plan.framework === 'tanstack' ? 'TanStack Start' : 'Next.js';
  const themeName = titleOf(id);
  const intro = {
    feature: `A [BitaKit](https://github.com/mvavesal/bitakit) plugin. Apps that install this package get
the "${title}" feature automatically: its services, actions and pages. Each app chooses where
the "${id}.open" link appears, for example with a slot placement.

\`\`\`sh
npm run dev        # playground app with the Inspector and sample data, reloads when src/ changes
npm test           # headless tests in tests/
npm run typecheck  # type-check the plugin
npm run build      # build dist/ for npm
\`\`\`

## Structure

| Folder | What goes there |
| --- | --- |
| \`src/services\` | Data and behavior (\`defineService\`) |
| \`src/actions\` | Operations for buttons, menus and links (\`defineAction\`) |
| \`src/events.ts\` | Typed events (\`defineEvents\`) |
| \`src/ui/pages\` | Plugin pages; the file path is the URL |
| \`tests\` | Headless tests with \`mountPlugin\` from \`@bitakit/core/testing\` |
| \`playground\` | A ${playgroundApp} app to try the plugin in; \`playground/src/setup.ts\` holds its sample data |
| \`marketplace\` | The package's page on the BitaKit marketplace |

These are the same conventions as a plugin inside an app, so you can move a folder from
\`src/plugins/${id}\` of an app into \`src/\` here, and back. Add files with
\`npx bitakit add action|service|page <name>\`.`,
    theme: `A [BitaKit](https://github.com/mvavesal/bitakit) theme. Apps with the App Shell
(\`@bitakit/shell\`) that install this package offer "${themeName}" under Settings → Themes; a
person chooses it there, it is not applied by itself.

\`\`\`sh
npm run dev        # playground app: choose "${themeName}" under Settings → Themes; reloads when src/ changes
npm run build      # build dist/ for npm; checks the theme file
\`\`\`

## Structure

| Folder | What goes there |
| --- | --- |
| \`src/themes\` | One file per theme, \`<id>.json\`: its colors in pairs (a surface with its text), for light and for dark |
| \`playground\` | A ${playgroundApp} app to try the theme in |
| \`marketplace\` | The package's page on the BitaKit marketplace |

The theme format is described in the README of \`@bitakit/shell\` ("Theme files"); the file's
\`$schema\` lets an editor check it. Tokens a theme leaves out keep the app's central theme. Add
another theme with \`npx bitakit add theme <id>\`.`,
    skill: `An agent skill for apps built with [BitaKit](https://github.com/mvavesal/bitakit), in the
open Agent Skills format. Apps that install this package copy it for their coding agents into
\`.agents/skills/${id}/\` and \`.claude/skills/${id}/\` with \`${copySkillsCommand}\`; an app
created with \`create-app --with\` gets it at once.

\`\`\`sh
npm run build      # build dist/ for npm; checks the skill
\`\`\`

## Structure

| Folder | What goes there |
| --- | --- |
| \`src/skills/${id}/SKILL.md\` | The skill: its \`description\` says when an agent uses it, the steps follow |
| \`src/skills/${id}/references\` | Longer material the skill links to, read only when it is needed |
| \`marketplace\` | The package's page on the BitaKit marketplace |

Add another skill with \`npx bitakit add skill <name>\`.`,
  }[sort];
  const pictures = {
    feature: `\`npm run shots\` starts the playground and photographs it with Playwright; the first run names
the one browser download it needs. The pictures show the playground's sample data: keep it
invented, without real names, mail addresses or keys.`,
    theme: `\`npm run shots\` starts the playground and photographs Settings → Themes with the theme chosen,
in light and dark, with Playwright; the first run names the one browser download it needs.`,
    skill: `A skill has no screen, so its page needs no pictures: the icon, the cover and the text carry
it. A picture of an agent using the skill is welcome; \`shots.json\` starts without scenes.`,
  }[sort];
  return `# ${plan.name}

${intro}

## Publish

\`\`\`sh
npm run build
npm publish
\`\`\`

Apps install it with \`npm install ${plan.name}\`; the plugin ID is \`${id}\`.

## List it on the BitaKit marketplace

The \`marketplace/\` folder is the package's page. It starts with the listing, the outline of the
page text and the scenes to photograph.

\`\`\`sh
${sort === 'skill' ? '' : 'npm run shots                   # the pictures, at the standard sizes, light and dark\n'}npm run page:check              # what the page still lacks, each finding with its fix
npx bitakit publish --dry-run   # shows the listing and the files; sends nothing
npx bitakit publish             # hands this version in as a draft and prints its preview link
\`\`\`

${pictures}

| In \`marketplace/\` | What it is |
| --- | --- |
| \`listing.json\` | The title and the summary, one sentence that says what a person can do with it; the first publish writes the item id into it |
| \`README.md\` | The page's text. Fill the outline; the tables between its \`bitakit\` markers are generated from \`src/\` |
| \`shots.json\` | The scenes to photograph: a page and, where needed, the steps before the picture |
| \`screenshots/\` | Pictures, shown in file-name order; \`npm run shots\` writes them |
| \`icon.svg\`, \`cover.png\` | The item's icon (square) and the picture on its card |
| \`videos/\` | Up to three MP4 videos; \`tour.png\` beside \`tour.mp4\` is its poster |

\`npx bitakit marketplace init\` writes a missing file of the page again and refreshes the
generated tables. \`npx bitakit publish\` reads \`package.json\` (name, version, description,
\`bitakit.title\`), the version on npm and this folder.

Sign this computer in once with \`npx bitakit login\`: it shows a code, you confirm it on the
marketplace, and the computer gets a key of its own for your publisher (owners and admins can
confirm). A CI job uses a key from the marketplace's Settings › Organization › API keys in
\`BITAKIT_MARKETPLACE_TOKEN\` instead. Keep keys out of the repository. \`--submit\` hands the draft
in for review at once; \`npx bitakit marketplace status\` shows what the reviewer said.
`;
}

/** The name of a skill from where it is installed (`.agents/skills/<name>/SKILL.md`). */
const skillName = ([file]) => path.basename(path.dirname(file));

/**
 * The package's AGENTS.md, which ships with it. The first part is for an agent building an app
 * that installs the package: what it adds, by ID, read from the source (`provides`, the record
 * `bitakit build` also writes). The second, between the BitaKit markers, is for work on the
 * package: the conventions of its sort, every `bitakit add` kind the CLI has, both skills and
 * the page.
 */
function pluginAgentGuide(plan, id, title, provides, sort = 'feature') {
  const code = (value) => `\`${value}\``;
  const appSkill = skillName(appDevelopmentSkillPaths);
  const publishingSkill = skillName(publishingSkillPaths);
  const what = {
    feature: 'plugin',
    theme: 'plugin that ships a theme',
    skill: 'plugin that ships an agent skill',
  }[sort];
  const inApp = {
    feature: () => {
      const offers = [
        ['Pages', provides.pages.map((page) => code(page.path))],
        [
          'Actions',
          provides.actions.map((action) =>
            action.title ? `${code(action.id)} (${action.title})` : code(action.id),
          ),
        ],
        ['Services', provides.services.map((service) => code(service.id))],
        ['Events', provides.events.map((event) => code(event.id))],
        ['Settings', provides.settings.map((setting) => code(setting.key))],
      ]
        .filter(([, values]) => values.length)
        .map(([label, values]) => `- ${label}: ${values.join(', ')}`)
        .join('\n');
      // How an app reaches each kind, shown with the package's own first ID of that kind.
      const reach = [
        provides.actions[0] && `\`<Action id="${provides.actions[0].id}">\``,
        provides.services[0] && `\`useServiceState('${provides.services[0].id}', ...)\``,
        provides.events[0] && `\`useEvent('${provides.events[0].id}', ...)\``,
      ].filter(Boolean);
      return `Installing the package is enough: the app discovers the plugin through \`bitakit.plugin\` in the
package's package.json, and nothing needs registering. It adds:

${offers}

- Use them by ID, never by importing the package's files: ${reach.join(', ')}.
- The app decides where the \`${id}.open\` link shows, for example in its \`src/setup.ts\`:
  \`scope.slots.attach({ slot: 'shell.navigation', actionId: '${id}.open' }, { availability: 'wait' })\`.
- \`@bitakit/core\`, \`@bitakit/ui\` and \`react\` are peer dependencies: the app installs them, so
  the app and the plugin share one copy.

Keep this part true as the package grows: what it adds, its IDs, and what an app must provide
(settings, environment values, other plugins).`;
    },
    theme:
      () => `Installing the package is enough in an app with the App Shell (\`@bitakit/shell\`): Settings →
Themes offers ${provides.themes.map((theme) => `"${theme.name}" (${code(`plugin:${id}:${theme.id}`)})`).join(', ')}
with the label "Plugin". It is not applied by itself: a person chooses it there.

- Without the App Shell the package adds nothing.
- \`@bitakit/core\` is a peer dependency: the app installs it.

Keep this part true as the package grows: its themes and their keys.`,
    skill:
      () => `The package ships the agent skill ${provides.skills.map((skill) => code(skill.name)).join(', ')}. In the app,
\`${copySkillsCommand}\` copies it into \`.agents/skills/<name>/\` and \`.claude/skills/<name>/\` (an
app created with \`create-app --with\` has it already); a copy someone edited is kept. An agent
session loads a skill when it starts.

- The package adds no screens, actions or services.
- \`@bitakit/core\` is a peer dependency: the app installs it.

Keep this part true as the package grows: its skills and what each is for.`,
  }[sort]();
  const work = {
    feature: `- \`src/services/<name>.ts\` (\`defineService\`, reached as \`services.${id}.<name>\`), \`src/actions/<name>.ts\`
  (\`defineAction\`, ID \`${id}.<name>\`), \`src/events.ts\` (\`defineEvents\`) and \`src/ui/pages/<path>.tsx\`
  (the file path is the URL): the same conventions as plugins in an app.`,
    theme: `- \`src/themes/<id>.json\` is one theme: \`$schema\`, \`id\`, \`name\`, \`shared\` and the colors in pairs (a
  surface with its text), each for \`light\` and for \`dark\`. Tokens it leaves out keep the app's
  central theme. The format is in \`@bitakit/shell\`'s README ("Theme files"). Change colors in
  pairs and keep text readable on its surface in both modes. Add a theme with
  \`npx bitakit add theme <id>\`.`,
    skill: `- \`src/skills/<name>/SKILL.md\` is one skill in the open Agent Skills format: \`name\` (the folder's
  name) and \`description\` in the frontmatter, then the steps. The description is all an agent
  reads to decide whether to use the skill: say what it helps with and when. Longer material
  goes into \`references/<topic>.md\` beside it, linked from SKILL.md. Text files only, and no
  \`metadata\` in the frontmatter (the installed copy's stamp uses it). Add a skill with
  \`npx bitakit add skill <name>\`. This package's skills are in \`src/skills/\`; the two in
  \`.agents/skills/\` are BitaKit's, for work on the package.`,
  }[sort];
  const run = {
    feature: `- \`npm run dev\` starts the playground (\`playground/\`) with the Inspector; it discovers \`src/\`
  directly. \`playground/src/setup.ts\` seeds sample data, so a page is never empty: keep it
  invented (no real names, mail addresses or keys) and change it with the data's shape.
- \`npm test\` runs \`tests/*.test.ts\` headlessly with \`mountPlugin\`, including
  \`src/setup.ts\`; keep services, actions and setup free of JSX and guard browser-only APIs. \`npm run typecheck\` and \`npm run build\` (dist/ for npm) use \`bitakit build\`.
- Keep \`@bitakit/core\`, \`@bitakit/ui\` and \`react\` in peerDependencies so apps load one copy.
- Use components from \`@bitakit/ui/components\` and the host theme; do not restyle them.`,
    theme: `- \`npm run dev\` starts the playground (\`playground/\`); it discovers \`src/\` directly, and
  Settings → Themes offers the theme. \`npm run build\` (dist/ for npm) checks the theme file.`,
    skill: `- \`npm run build\` (dist/ for npm) copies the skill into \`dist/skills/\` and checks it. There is
  no playground: a skill has no screen.`,
  }[sort];
  const pictures = {
    feature: `\`npm run shots\` takes the pictures from the playground`,
    theme: `\`npm run shots\` photographs Settings → Themes in the playground with the theme chosen`,
    skill: `a skill needs no pictures (\`shots.json\` starts without scenes)`,
  }[sort];
  return `# ${title} (\`${plan.name}\`)

One BitaKit ${what} with the ID "${id}", published as an npm package. This guide ships with the
package (\`node_modules/${plan.name}/AGENTS.md\`): the first part is for agents building an app
that installs it, the second for work on the package itself.

## In an app that installs this package

${inApp}

<!-- BEGIN:bitakit-agent-rules -->

## Working on this package

${work}
- Add a file with \`npx bitakit add <kind> <name>\`. The kinds: ${contributionKinds.map(code).join(', ')}.
  \`events\`, \`settings\` and \`settings-page\` take no name (one file per plugin); \`layout\` takes
  \`<family>\` or \`<family>/<variant>\`; \`test\` and \`--server\` work in an app only${sort === 'feature' ? " (this package's\n  tests live in \\`tests/\\`)" : ''}.
- Two skills are installed in \`.agents/skills/\` and \`.claude/skills/\`: \`${appSkill}\` for
  feature work and \`${publishingSkill}\` for the marketplace page and handing it in
  (\`$<name>\` in Codex, \`/<name>\` in Claude Code, otherwise read \`.agents/skills/<name>/SKILL.md\`).
${run}
- Never edit generated files: \`.bitakit/\` and \`dist/\`.
- \`marketplace/\` is this plugin's marketplace page: \`listing.json\` (title and summary),
  \`README.md\` (the page text; the tables between its \`bitakit\` markers are generated, never
  edit them), \`shots.json\` (the scenes to photograph), \`screenshots/\`, \`videos/\`, and
  \`icon.svg\` and \`cover.png\`. ${pictures},
  \`npm run page:check\` lists what the page still lacks and \`npx bitakit publish --dry-run\`
  shows the listing; none of them sends anything. Never write a screenshot script: change
  \`shots.json\`${sort === 'feature' ? ' or the sample data' : ''}. The \`${publishingSkill}\` skill has the whole path.
- Run \`npm publish\`, \`npx bitakit login\` and \`npx bitakit publish\` without \`--dry-run\` only
  when the user asks: publishing uploads with their publisher key (from \`npx bitakit login\`,
  which the user confirms in their browser, or \`BITAKIT_MARKETPLACE_TOKEN\` in CI). A key never
  goes into a file.
- This file and \`CLAUDE.md\` are in \`files\` of package.json: when the package's public
  contract changes, update the first part in the same change.

<!-- END:bitakit-agent-rules -->
`;
}
