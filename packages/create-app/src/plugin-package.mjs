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
  titleOf,
} from '@bitakit/cli';
import {
  bitakitRange,
  packageRange,
  playwrightVersion,
  writeProjectFiles,
} from './project-files.mjs';
import { useLocalPackages } from './create-app.mjs';

/**
 * A standalone plugin package: the same folders as a plugin inside an app, a headless test, a
 * playground app (an npm workspace) that discovers the package source with hot reload and starts
 * with sample data, and the start of its marketplace page (`marketplace/`, the two agent skills
 * and the marketplace's MCP address), written by the same function as `bitakit marketplace init`.
 */
export async function createPluginPackage(plan, { run, createApp, packagesDir }) {
  const id = plan.pluginId ?? packagePluginId(plan.name);
  const title = titleOf(id);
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
    workspaces: ['playground'],
    scripts: {
      dev: 'npm run dev --workspace playground',
      build: 'bitakit build',
      typecheck: 'bitakit build --check',
      test: 'node --test tests/*.test.ts',
      prepublishOnly: 'bitakit build',
    },
    peerDependencies: {
      '@bitakit/core': bitakitRange,
      '@bitakit/ui': bitakitRange,
      react: '^19.0.0',
    },
    // React is added below with the playground's exact version, so both share one copy.
    devDependencies: {
      '@bitakit/cli': packageRange('cli'),
      '@bitakit/core': packageRange('core'),
      '@bitakit/discovery': packageRange('discovery'),
      '@bitakit/ui': bitakitRange,
      '@types/react': '^19',
      // The browser `bitakit marketplace shots` takes the page's pictures with.
      playwright: playwrightVersion,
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
    'README.md': pluginReadme(plan, id, title),
    'CLAUDE.md': '@AGENTS.md\n',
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
  await writeProjectFiles(path.join(plan.target, 'src'), pluginFiles(id));
  // The guide lists what the package offers as its source says it, not as this file remembers it.
  const provides = await projectProvides(await findProject(plan.target));
  await writeProjectFiles(plan.target, {
    'AGENTS.md': pluginAgentGuide(plan, id, title, provides),
  });
  // The page skeleton, both skills, .mcp.json and the page's scripts: one function for a new
  // package and for an existing one that joins later, so the two never differ.
  const page = await initMarketplacePage({ cwd: plan.target, summary: plan.summary });
  if (!page.ok) throw new Error(page.problems.join('\n'));
  const playground = path.join(plan.target, 'playground');
  await createApp(
    { ...plan, type: 'app', target: playground, name: 'playground', sample: false, install: false },
    { run, install: false },
  );
  await configurePlayground(plan, playground, id);
  // One React for the plugin source and the playground: develop against the playground's version.
  const rootFile = path.join(plan.target, 'package.json');
  const root = JSON.parse(await readFile(rootFile, 'utf8'));
  const { dependencies = {} } = JSON.parse(
    await readFile(path.join(playground, 'package.json'), 'utf8'),
  );
  for (const name of ['react', 'react-dom'])
    if (dependencies[name]) root.devDependencies[name] = dependencies[name];
  await writeFile(rootFile, JSON.stringify(root, null, 2) + '\n');
  if (packagesDir) {
    await useLocalPackages(plan.target, packagesDir);
    await useLocalPackages(playground, packagesDir);
    // npm reads overrides from the workspace root only.
    const file = path.join(playground, 'package.json');
    const { overrides, ...rest } = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify(rest, null, 2) + '\n');
  }
  if (plan.install) await run('npm', ['install'], plan.target);
  return plan.target;
}

/**
 * The playground shows the Inspector, discovers the package source with hot reload and seeds the
 * plugin's service at start, so its page is never empty in the browser or in a picture.
 */
async function configurePlayground(plan, playground, id) {
  const file = path.join(playground, 'package.json');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  manifest.name = `${plan.name}-playground`;
  manifest.private = true;
  manifest.dependencies['@bitakit/devtools'] = bitakitRange;
  const inspector = `import { Inspector } from '@bitakit/devtools';`;
  await writeProjectFiles(playground, {
    'package.json': JSON.stringify(manifest, null, 2) + '\n',
    'src/setup.ts': `import type { Setup } from '@bitakit/core';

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
`,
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

function pluginReadme(plan, id, title) {
  return `# ${plan.name}

A [BitaKit](https://github.com/mvavesal/bitakit) plugin. Apps that install this package get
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
| \`playground\` | A ${plan.framework === 'tanstack' ? 'TanStack Start' : 'Next.js'} app to try the plugin in; \`playground/src/setup.ts\` holds its sample data |
| \`marketplace\` | The package's page on the BitaKit marketplace |

These are the same conventions as a plugin inside an app, so you can move a folder from
\`src/plugins/${id}\` of an app into \`src/\` here, and back. Add files with
\`npx bitakit add action|service|page <name>\`.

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
npm run shots                   # the pictures, at the standard sizes, light and dark
npm run page:check              # what the page still lacks, each finding with its fix
npx bitakit publish --dry-run   # shows the listing and the files; sends nothing
npx bitakit publish             # hands this version in as a draft and prints its preview link
\`\`\`

\`npm run shots\` starts the playground and photographs it with Playwright; the first run names
the one browser download it needs. The pictures show the playground's sample data: keep it
invented, without real names, mail addresses or keys.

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
 * package: the conventions, every `bitakit add` kind the CLI has, both skills and the page.
 */
function pluginAgentGuide(plan, id, title, provides) {
  const code = (value) => `\`${value}\``;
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
  const appSkill = skillName(appDevelopmentSkillPaths);
  const publishingSkill = skillName(publishingSkillPaths);
  return `# ${title} (\`${plan.name}\`)

One BitaKit plugin with the ID "${id}", published as an npm package. This guide ships with the
package (\`node_modules/${plan.name}/AGENTS.md\`): the first part is for agents building an app
that installs it, the second for work on the package itself.

## In an app that installs this package

Installing the package is enough: the app discovers the plugin through \`bitakit.plugin\` in the
package's package.json, and nothing needs registering. It adds:

${offers}

- Use them by ID, never by importing the package's files: ${reach.join(', ')}.
- The app decides where the \`${id}.open\` link shows, for example in its \`src/setup.ts\`:
  \`scope.slots.attach({ slot: 'shell.navigation', actionId: '${id}.open' }, { availability: 'wait' })\`.
- \`@bitakit/core\`, \`@bitakit/ui\` and \`react\` are peer dependencies: the app installs them, so
  the app and the plugin share one copy.

Keep this part true as the package grows: what it adds, its IDs, and what an app must provide
(settings, environment values, other plugins).

<!-- BEGIN:bitakit-agent-rules -->

## Working on this package

- \`src/services/<name>.ts\` (\`defineService\`, reached as \`services.${id}.<name>\`), \`src/actions/<name>.ts\`
  (\`defineAction\`, ID \`${id}.<name>\`), \`src/events.ts\` (\`defineEvents\`) and \`src/ui/pages/<path>.tsx\`
  (the file path is the URL): the same conventions as plugins in an app.
- Add a file with \`npx bitakit add <kind> <name>\`. The kinds: ${contributionKinds.map(code).join(', ')}.
  \`events\`, \`settings\` and \`settings-page\` take no name (one file per plugin); \`layout\` takes
  \`<family>\` or \`<family>/<variant>\`; \`test\` and \`--server\` work in an app only (this package's
  tests live in \`tests/\`).
- Two skills are installed in \`.agents/skills/\` and \`.claude/skills/\`: \`${appSkill}\` for
  feature work and \`${publishingSkill}\` for the marketplace page and handing it in
  (\`$<name>\` in Codex, \`/<name>\` in Claude Code, otherwise read \`.agents/skills/<name>/SKILL.md\`).
- \`npm run dev\` starts the playground (\`playground/\`) with the Inspector; it discovers \`src/\`
  directly. \`playground/src/setup.ts\` seeds sample data, so a page is never empty: keep it
  invented (no real names, mail addresses or keys) and change it with the data's shape.
- \`npm test\` runs \`tests/*.test.ts\` headlessly with \`mountPlugin\`, including
  \`src/setup.ts\`; keep services, actions and setup free of JSX and guard browser-only APIs. \`npm run typecheck\` and \`npm run build\` (dist/ for npm) use \`bitakit build\`.
- Keep \`@bitakit/core\`, \`@bitakit/ui\` and \`react\` in peerDependencies so apps load one copy.
- Use components from \`@bitakit/ui/components\` and the host theme; do not restyle them.
- Never edit generated files: \`.bitakit/\` and \`dist/\`.
- \`marketplace/\` is this plugin's marketplace page: \`listing.json\` (title and summary),
  \`README.md\` (the page text; the tables between its \`bitakit\` markers are generated, never
  edit them), \`shots.json\` (the scenes to photograph), \`screenshots/\`, \`videos/\`, and
  \`icon.svg\` and \`cover.png\`. \`npm run shots\` takes the pictures from the playground,
  \`npm run page:check\` lists what the page still lacks and \`npx bitakit publish --dry-run\`
  shows the listing; none of them sends anything. Never write a screenshot script: change
  \`shots.json\` or the sample data. The \`${publishingSkill}\` skill has the whole path.
- Run \`npm publish\`, \`npx bitakit login\` and \`npx bitakit publish\` without \`--dry-run\` only
  when the user asks: publishing uploads with their publisher key (from \`npx bitakit login\`,
  which the user confirms in their browser, or \`BITAKIT_MARKETPLACE_TOKEN\` in CI). A key never
  goes into a file.
- This file and \`CLAUDE.md\` are in \`files\` of package.json: when the package's public
  contract changes, update the first part in the same change.

<!-- END:bitakit-agent-rules -->
`;
}
