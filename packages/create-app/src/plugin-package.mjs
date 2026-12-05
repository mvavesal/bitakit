import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packagePluginId, pluginFiles, titleOf } from '@bitakit/cli';
import { bitakitRange, packageRange, writeProjectFiles } from './project-files.mjs';
import { useLocalPackages } from './create-app.mjs';

/**
 * A standalone plugin package: the same folders as a plugin inside an app, a headless test, a
 * playground app (an npm workspace) that discovers the package source with hot reload, and the
 * `marketplace/` folder `bitakit publish` reads its marketplace page from.
 */
export async function createPluginPackage(plan, { run, createApp, packagesDir }) {
  const id = packagePluginId(plan.name);
  const title = titleOf(id);
  await mkdir(plan.target, { recursive: true });
  const manifest = {
    name: plan.name,
    version: '0.1.0',
    description: `${title} plugin for BitaKit apps.`,
    type: 'module',
    exports: {
      './package.json': './package.json',
      './plugin': { types: './dist/plugin.d.ts', default: './dist/plugin.js' },
    },
    files: ['dist'],
    // Apps that install this package discover the plugin through this entry.
    bitakit: { plugin: './plugin', id },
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
    'AGENTS.md': pluginAgentRules(id),
    'CLAUDE.md': '@AGENTS.md\n',
    // Keeps the folder in Git until the first picture is there; `files` keeps it out of npm.
    'marketplace/screenshots/.gitkeep': '',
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

/** The playground shows the Inspector and discovers the package source with hot reload. */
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

// Host-owned placement: the plugin also works without Shell.
const setup: Setup = ({ scope }) => {
  scope.slots.attach({ slot: 'shell.navigation', actionId: '${id}.open' }, { availability: 'wait' });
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
npm run dev        # playground app with the Inspector, reloads when src/ changes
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
| \`playground\` | A ${plan.framework === 'tanstack' ? 'TanStack Start' : 'Next.js'} app to try the plugin in |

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

\`\`\`sh
npx bitakit publish --dry-run   # shows the listing and the files; sends nothing
npx bitakit publish             # hands this version in as a draft and prints its preview link
\`\`\`

The command reads \`package.json\` (name, version, description, \`bitakit.title\`), the version
on npm and the \`marketplace/\` folder. Nothing in that folder is required:

| In \`marketplace/\` | What it is |
| --- | --- |
| \`icon.svg\`, \`cover.png\` | The item's icon (square) and the picture on its card |
| \`screenshots/\` | Pictures, shown in file-name order (\`01-list.png\`, \`02-editor.png\`) |
| \`videos/\` | Up to three MP4 videos; \`tour.png\` beside \`tour.mp4\` is its poster |
| \`README.md\` | The page's text, when it should differ from this README |
| \`listing.json\` | Only what you set yourself; the first publish writes the item id into it |

Sign this computer in once with \`npx bitakit login\`: it shows a code, you confirm it on the
marketplace, and the computer gets a key of its own for your publisher (owners and admins can
confirm). A CI job uses a key from the marketplace's Settings › Organization › API keys in
\`BITAKIT_MARKETPLACE_TOKEN\` instead. Keep keys out of the repository. \`--submit\` hands the draft
in for review at once; \`npx bitakit marketplace status\` shows what the reviewer said.
`;
}

function pluginAgentRules(id) {
  return `<!-- BEGIN:bitakit-agent-rules -->

# BitaKit plugin package

This package is one BitaKit plugin with the ID "${id}". Apps that install it discover it
through \`bitakit.plugin\` in package.json; nothing needs registering.

- \`src/services/<name>.ts\` (\`defineService\`, reached as \`services.${id}.<name>\`), \`src/actions/<name>.ts\`
  (\`defineAction\`, ID \`${id}.<name>\`), \`src/events.ts\` (\`defineEvents\`) and \`src/ui/pages/<path>.tsx\`
  (the file path is the URL): the same conventions as plugins in an app.
- Add files with \`npx bitakit add action|service|page|interceptor|config <name>\`; declare events once
  with \`npx bitakit add events\`.
- \`npm run dev\` starts the playground (\`playground/\`) with the Inspector; it discovers \`src/\`
  directly. \`npm test\` runs \`tests/*.test.ts\` headlessly with \`mountPlugin\`, including
  \`src/setup.ts\`; keep services, actions and setup free of JSX and guard browser-only APIs. \`npm run typecheck\` and \`npm run build\` (dist/ for npm) use \`bitakit build\`.
- Keep \`@bitakit/core\`, \`@bitakit/ui\` and \`react\` in peerDependencies so apps load one copy.
- Use components from \`@bitakit/ui/components\` and the host theme; do not restyle them.
- Never edit generated files: \`.bitakit/\` and \`dist/\`.
- \`marketplace/\` holds this plugin's marketplace page: \`icon.svg\`, \`cover.png\`, \`screenshots/\`
  (file-name order), \`videos/\` (MP4, a picture of the same name is the poster), an optional
  \`README.md\` and \`listing.json\` with only the fields set by hand. \`npx bitakit publish --dry-run\`
  shows the listing; \`npx bitakit check-page /${id} --screenshot marketplace/screenshots/01-<name>.png\`
  takes a picture of the running playground. Run \`npx bitakit publish\` without \`--dry-run\` only
  when the user asks: it uploads with their publisher key (from \`npx bitakit login\`, which the user
  confirms in their browser, or \`BITAKIT_MARKETPLACE_TOKEN\` in CI). A key never goes into a file.

<!-- END:bitakit-agent-rules -->
`;
}
