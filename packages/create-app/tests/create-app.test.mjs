import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  writeFile,
  rm,
  symlink,
  access,
  chmod,
  stat,
} from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execa } from 'execa';
import { fileURLToPath } from 'node:url';
import { planProject, createApp, createProject, useLocalPackages } from '../src/create-app.mjs';
import { presetNames } from '../src/presets.mjs';
import { createInExistingFolder } from '../src/existing-folder.mjs';
import {
  bitakitRange,
  minimumVersions,
  packageRange,
  playwrightVersion,
  releaseLineRange,
} from '../src/project-files.mjs';
import { detectPackageManager } from '../src/package-manager.mjs';
import { downloadStarter, readStarterItem, setupQuestions, setupText } from '../src/starter.mjs';
import {
  addItemPackages,
  itemNextSteps,
  itemSetup,
  itemSummary,
  missingNeeds,
  parseItem,
  parseItems,
  readItems,
  setUpItems,
  skillLines,
} from '../src/items.mjs';
import {
  bundledSkillFiles,
  contributionKinds,
  initMarketplacePage,
  packStarter,
  readSkillFiles,
  reservedPluginNames,
} from '@bitakit/cli';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

async function workspace(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bitakit-create-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
const read = (target, file) => readFile(path.join(target, file), 'utf8');
const exists = (target, file) => access(path.join(target, file));
const missing = (target, file) => assert.rejects(access(path.join(target, file)));

// The official scaffolds are replaced by their minimal output; the real scaffold/install/build
// path is verified against packed packages separately.
const scaffoldedNextConfig = `import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
`;

async function scaffoldNext(command, args) {
  assert.equal(command, process.execPath);
  assert.ok(args.includes('--skip-install'));
  assert.ok(args.includes('--disable-git'));
  assert.ok(args.includes('--no-cache-components'));
  const target = args[1];
  await mkdir(path.join(target, 'src/app'), { recursive: true });
  await writeFile(
    path.join(target, 'package.json'),
    JSON.stringify({
      dependencies: { next: '16.4.6', react: '19.2.0', 'react-dom': '19.2.0' },
      devDependencies: {},
      scripts: {},
    }),
  );
  await writeFile(path.join(target, 'src/app/page.tsx'), 'export default function Page() {}');
  await writeFile(path.join(target, 'src/app/layout.tsx'), 'export default function Layout() {}');
  await writeFile(path.join(target, 'src/app/globals.css'), '@import "tailwindcss";\n');
  // create-next-app 16.4 wires Tailwind through a Turbopack loader rule in next.config.ts.
  await writeFile(path.join(target, 'next.config.ts'), scaffoldedNextConfig);
  await writeFile(path.join(target, '.gitignore'), 'node_modules/\n');
  await writeFile(path.join(target, 'AGENTS.md'), '<!-- next rules -->\n');
}
async function scaffoldStart(command, args) {
  assert.equal(command, process.execPath);
  assert.ok(args.includes('--blank'));
  assert.ok(args.includes('--no-install'));
  assert.ok(args.includes('--no-git'));
  const target = args[args.indexOf('--target-dir') + 1];
  await mkdir(path.join(target, 'src/routes'), { recursive: true });
  await writeFile(
    path.join(target, 'package.json'),
    JSON.stringify({
      dependencies: { react: '19.2.0', 'react-dom': '19.2.0' },
      scripts: { dev: 'vite dev', build: 'vite build' },
    }),
  );
  await writeFile(path.join(target, 'src/routes/index.tsx'), 'export {};');
  await writeFile(path.join(target, 'src/routes/__root.tsx'), 'export {};');
}

test('rejects existing projects, files and symlinks without touching user files', async (t) => {
  const root = await workspace(t);
  const existing = path.join(root, 'existing');
  await mkdir(path.join(existing, '.git'), { recursive: true });
  await writeFile(path.join(existing, 'package.json'), '{}');
  await writeFile(path.join(existing, 'keep.txt'), 'user content');
  await writeFile(path.join(root, 'file'), '');
  await symlink(existing, path.join(root, 'linked'));
  // Only the unexpected entries are listed; .git is allowed.
  await assert.rejects(
    planProject(existing),
    /already exists: .*existing\..* also contains keep\.txt, package\.json\. Choose a new directory\./,
  );
  await assert.rejects(planProject(path.join(root, 'file')), /already exists/);
  await assert.rejects(planProject(path.join(root, 'linked')), /already exists/);
  await assert.rejects(createProject({ target: existing }, { run: scaffoldNext }), /keep\.txt/);
  assert.equal(await readFile(path.join(existing, 'keep.txt'), 'utf8'), 'user content');
  assert.equal(await read(existing, 'package.json'), '{}');
  assert.deepEqual(await readdir(root), ['existing', 'file', 'linked']);
});

test('the package manager that started the generator scaffolds, installs and runs the app', async (t) => {
  assert.equal(
    detectPackageManager({ npm_config_user_agent: 'pnpm/11.5.0 npm/? node/v24' }),
    'pnpm',
  );
  assert.equal(
    detectPackageManager({ npm_config_user_agent: 'yarn/1.22.22 npm/? node/v24' }),
    'yarn',
  );
  assert.equal(detectPackageManager({ npm_config_user_agent: 'bun/1.3.0 npm/? node/v24' }), 'bun');
  assert.equal(detectPackageManager({}), 'npm', 'npm when nothing says otherwise');
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'app'), { packageManager: 'pnpm' });
  assert.equal(plan.packageManager, 'pnpm');
  const calls = [];
  await createProject(plan, {
    run: async (command, args, cwd) => {
      calls.push({ command, args, cwd });
      if (command === process.execPath) await scaffoldNext(command, args);
    },
  });
  assert.ok(calls[0].args.includes('--use-pnpm'), 'create-next-app prepares a pnpm project');
  assert.deepEqual(calls.at(-1), { command: 'pnpm', args: ['install'], cwd: plan.target });
  const readmeText = await read(plan.target, 'README.md');
  assert.match(readmeText, /pnpm run dev/);
  assert.doesNotMatch(readmeText, /(^|[^p])npm run/m);

  await assert.rejects(
    planProject(path.join(root, 'x'), { packageManager: 'deno' }),
    /Unknown package manager/,
  );
  await assert.rejects(
    planProject(path.join(root, 'pkg'), { type: 'plugin', packageManager: 'pnpm' }),
    /plugin package uses npm workspaces/,
  );
  assert.equal(
    (await planProject(path.join(root, 'pkg'), { type: 'plugin' })).packageManager,
    'npm',
  );
});

test('an empty folder becomes the app; scaffolding runs in a sibling and installing in place', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'here');
  await mkdir(target);
  const plan = await planProject(target);
  assert.deepEqual(plan.existing, []);
  const calls = [];
  const result = await createProject(plan, {
    run: async (command, args, cwd) => {
      calls.push({ command, args, cwd });
      if (command !== 'npm') await scaffoldNext(command, args);
    },
  });
  // After the install the result also says what was chosen and set up for marketplace items and
  // which agent skills the installed packages brought: nothing here.
  assert.deepEqual(result, {
    target,
    kept: [],
    selection: { chosen: [], open: [] },
    setup: { written: [], install: [], open: [] },
    skills: { skills: [], problems: [] },
  });
  // The scaffolder sees a new folder with the target's name next to the target.
  const staged = calls[0].args[1];
  assert.equal(path.basename(staged), 'here');
  assert.equal(path.dirname(path.dirname(staged)), root);
  assert.deepEqual(calls.at(-1), { command: 'npm', args: ['install'], cwd: target });
  assert.deepEqual(await readdir(root), ['here']);
  await exists(target, 'src/app/layout.tsx');
  await exists(target, '.agents/skills/bitakit-app-development/references/slots.md');
  await exists(target, '.claude/skills/bitakit-app-development/SKILL.md');
  assert.equal(await read(target, 'CLAUDE.md'), '@AGENTS.md\n');
  assert.match(await read(target, 'AGENTS.md'), /^<!-- next rules -->\n\n<!-- BEGIN:bitakit/);
  assert.equal(
    JSON.parse(await read(target, 'package.json')).dependencies['@bitakit/core'],
    packageRange('core'),
  );
});

test('generated projects depend on the release line, not the generator version', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(bitakitRange, releaseLineRange(manifest.version));
  assert.equal(releaseLineRange('0.2.4'), '^0.2.0');
  assert.equal(releaseLineRange('0.3.0'), '^0.3.0');
  assert.equal(releaseLineRange('1.4.2'), '^1.0.0');
  // A minimum raises the start of the range for an API the generated files use, within the line.
  for (const [name, version] of Object.entries(minimumVersions)) {
    assert.equal(releaseLineRange(version), bitakitRange, `${name} stays on the release line`);
    assert.equal(packageRange(name), `^${version}`);
  }
  assert.equal(packageRange('core'), bitakitRange);
  assert.equal(packageRange('ui'), bitakitRange);
  // Package themes and skills need the releases that read them.
  assert.equal(packageRange('discovery'), '^0.3.12');
  assert.equal(packageRange('shell'), '^0.3.7');
});

/** Writes `files` (relative path to content) into `target`. */
async function seed(target, files) {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(target, file)), { recursive: true });
    await writeFile(path.join(target, file), content);
  }
}

const nextRules =
  '<!-- BEGIN:nextjs-agent-rules -->\nNext.js rules\n<!-- END:nextjs-agent-rules -->\n';

/** The minimal Next scaffold with create-next-app's own managed AGENTS.md block. */
async function scaffoldNextWithRules(command, args) {
  await scaffoldNext(command, args);
  await writeFile(path.join(args[1], 'AGENTS.md'), nextRules);
}

/** Asserts that `rules` begins with `start` and has each managed block once, framework first. */
function assertMergedRules(rules, start) {
  assert.ok(rules.startsWith(start), rules);
  assert.equal(rules.match(/BEGIN:nextjs-agent-rules/g).length, 1);
  assert.equal(rules.match(/BEGIN:bitakit-agent-rules/g).length, 1);
  assert.ok(rules.indexOf('END:nextjs-agent-rules') < rules.indexOf('BEGIN:bitakit-agent-rules'));
}

test('a folder with .git and agent files keeps them and gains the rules, import and skill', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'workspace');
  const files = {
    '.git/HEAD': 'ref: refs/heads/main\n',
    'AGENTS.md': `# Team rules\n\nBe brief.\n\n${nextRules}`,
    'CLAUDE.md': '# Claude\n\nUse tabs.\n',
    '.claude/settings.local.json': '{ "permissions": { "allow": [] } }\n',
    '.agents/skills/bitakit-app-development/SKILL.md': 'team copy\n',
    '.gitignore': 'node_modules/\n.env\n',
    '.vscode/settings.json': '{ "editor.tabSize": 2 }\n',
  };
  await seed(target, files);
  const plan = await planProject(target, { install: false });
  assert.deepEqual(plan.existing, [
    '.agents',
    '.claude',
    '.git',
    '.gitignore',
    '.vscode',
    'AGENTS.md',
    'CLAUDE.md',
  ]);
  const { kept } = await createProject(plan, {
    run: async (command, args) => {
      // create-next-app's managed block is already present in the user's file.
      await scaffoldNextWithRules(command, args);
      await mkdir(path.join(args[1], '.vscode'));
      await writeFile(path.join(args[1], '.vscode/settings.json'), '{}\n');
    },
  });
  // The user's files win over generated ones, and the caller learns which were not applied.
  assert.deepEqual(kept.sort(), [
    '.agents/skills/bitakit-app-development',
    '.vscode/settings.json',
  ]);
  assert.equal(await read(target, '.vscode/settings.json'), files['.vscode/settings.json']);
  assert.equal(await read(target, '.git/HEAD'), files['.git/HEAD']);
  assert.equal(
    await read(target, '.claude/settings.local.json'),
    files['.claude/settings.local.json'],
  );
  assertMergedRules(
    await read(target, 'AGENTS.md'),
    `# Team rules\n\nBe brief.\n\n${nextRules}\n<!-- BEGIN:bitakit-agent-rules -->`,
  );
  assert.equal(await read(target, 'CLAUDE.md'), '# Claude\n\nUse tabs.\n\n@AGENTS.md\n');
  // Missing generated lines go first, so the user's own patterns still win.
  assert.equal(
    await read(target, '.gitignore'),
    '# Generated by BitaKit discovery\nsrc/bitakit.gen.*\n\nnode_modules/\n.env\n',
  );
  // An existing skill folder is preserved whole; the other agent folder gains the skill.
  assert.equal(
    await read(target, '.agents/skills/bitakit-app-development/SKILL.md'),
    'team copy\n',
  );
  await missing(target, '.agents/skills/bitakit-app-development/references');
  await exists(target, '.claude/skills/bitakit-app-development/references/slots.md');
  await exists(target, 'next.config.ts');
  assert.deepEqual(await readdir(root), ['workspace']);
});

test('a plain AGENTS.md gains the framework rules and then the BitaKit rules', async (t) => {
  const target = path.join(await workspace(t), 'here');
  await seed(target, { 'AGENTS.md': '# Team rules\n' });
  const plan = await planProject(target, { install: false });
  await createProject(plan, { run: scaffoldNextWithRules });
  const rules = await read(target, 'AGENTS.md');
  assertMergedRules(rules, '# Team rules\n\n<!-- BEGIN:nextjs-agent-rules -->');
  assert.equal(await read(target, 'CLAUDE.md'), '@AGENTS.md\n');
});

test('linked AGENTS.md and CLAUDE.md get the rules once and no self-import', async (t) => {
  const root = await workspace(t);
  for (const [link, file] of [
    ['AGENTS.md', 'CLAUDE.md'],
    ['CLAUDE.md', 'AGENTS.md'],
  ]) {
    const target = path.join(root, `linked-${file.toLowerCase().replace('.md', '')}`);
    await seed(target, { [file]: '# Team rules\n' });
    await symlink(file, path.join(target, link));
    const plan = await planProject(target, { install: false });
    const { kept } = await createProject(plan, { run: scaffoldNextWithRules });
    assert.deepEqual(kept, []);
    const rules = await read(target, file);
    assertMergedRules(rules, '# Team rules\n\n<!-- BEGIN:nextjs-agent-rules -->');
    assert.doesNotMatch(rules, /^@AGENTS\.md/m);
    assert.equal(await read(target, link), rules);
  }
});

test('a link out of the project or a dangling link is kept and reported', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'here');
  await seed(root, { 'shared/AGENTS.md': '# Shared rules\n' });
  await mkdir(target);
  await symlink(path.join(root, 'shared/AGENTS.md'), path.join(target, 'AGENTS.md'));
  await symlink('missing.md', path.join(target, 'CLAUDE.md'));
  const plan = await planProject(target, { install: false });
  const { kept } = await createProject(plan, { run: scaffoldNextWithRules });
  assert.deepEqual(kept.sort(), ['AGENTS.md', 'CLAUDE.md']);
  assert.equal(await read(root, 'shared/AGENTS.md'), '# Shared rules\n');
});

test("generated .gitignore lines go first, so the user's negations stay effective", async (t) => {
  const target = path.join(await workspace(t), 'here');
  const own = '# dotenv environment variable files\n.env\n.env.*\n!.env.example\n';
  await seed(target, { '.gitignore': own, LICENSE: 'MIT\n' });
  const plan = await planProject(target, { install: false });
  await createProject(plan, {
    run: async (command, args) => {
      await scaffoldNext(command, args);
      await writeFile(path.join(args[1], '.gitignore'), 'node_modules/\n\n# env files\n.env*\n');
    },
  });
  assert.equal(
    await read(target, '.gitignore'),
    `node_modules/\n\n# env files\n.env*\n\n# Generated by BitaKit discovery\nsrc/bitakit.gen.*\n\n${own}`,
  );
});

test('a failed scaffold leaves the existing folder unchanged and removes the staging folder', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'here');
  await mkdir(target);
  await writeFile(path.join(target, 'AGENTS.md'), '# Rules\n');
  const plan = await planProject(target, { install: false });
  await assert.rejects(
    createProject(plan, {
      run: async (command, args) => {
        await scaffoldNext(command, args);
        throw new Error('Scaffold failed');
      },
    }),
    (error) => error.targetUnchanged && /Scaffold failed/.test(error.message),
  );
  assert.deepEqual(await readdir(root), ['here']);
  assert.deepEqual(await readdir(target), ['AGENTS.md']);
  assert.equal(await read(target, 'AGENTS.md'), '# Rules\n');
});

// Directory permissions do not restrict root, and Windows ignores the mode bits used here.
const permissions = process.platform !== 'win32' && process.getuid?.() !== 0;

test(
  'without write access next to the folder, staging happens inside it',
  { skip: !permissions && 'directory permissions are not enforced' },
  async (t) => {
    const root = await workspace(t);
    const parent = path.join(root, 'locked');
    const target = path.join(parent, 'here');
    await mkdir(target, { recursive: true });
    const plan = await planProject(target, { type: 'plugin', install: false });
    let scaffolded;
    await chmod(parent, 0o555);
    try {
      await createProject(plan, {
        run: async (command, args) => {
          scaffolded = args[1];
          await scaffoldNext(command, args);
        },
      });
    } finally {
      await chmod(parent, 0o755);
    }
    // <target>/<staging>/here/playground; nothing is left behind in either folder.
    assert.equal(path.dirname(path.dirname(path.dirname(scaffolded))), target);
    assert.deepEqual(await readdir(parent), ['here']);
    assert.ok((await readdir(target)).every((entry) => !entry.startsWith('.bitakit-staging-')));
    // Plugin packages use the same mechanism.
    assert.equal(JSON.parse(await read(target, 'package.json')).name, 'here');
    await exists(target, 'playground/next.config.ts');
  },
);

test('the package name comes from the folder name', async (t) => {
  const root = await workspace(t);
  await mkdir(path.join(root, 'My App'));
  await assert.rejects(
    planProject(path.join(root, 'My App')),
    /Invalid project name "My App": .*rename the folder or choose a new directory/,
  );
});

test('defaults to the full app frame and resolves prerequisites before writing', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'app');
  assert.deepEqual((await planProject(target)).features, ['preferences', 'shell', 'quick-search']);
  assert.deepEqual((await planProject(target, { features: [] })).features, []);
  assert.deepEqual((await planProject(target, { features: ['quick-search'] })).features, [
    'preferences',
    'shell',
    'quick-search',
  ]);
  const plugin = await planProject(target, { type: 'plugin', features: [], sample: true });
  assert.equal(plugin.type, 'plugin');
  assert.equal(plugin.sample, false);
  assert.deepEqual(plugin.features, ['preferences', 'shell', 'quick-search']);
  await assert.rejects(planProject(target, { framework: 'unsupported' }), /Unsupported framework/);
  await assert.rejects(planProject(target, { features: ['unknown'] }), /Unknown feature/);
  await assert.rejects(planProject(target, { type: 'widget' }), /Unknown project type/);
  await assert.rejects(planProject(path.join(root, 'Bad Name')), /Invalid project name/);
  await missing(root, 'app');
});

test('a bare app wraps next.config, mounts one provider, imports one generated stylesheet and renders plugin pages', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'app'), { features: [], install: false });
  await createApp(plan, { run: scaffoldNext });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.dependencies['@bitakit/shell'], undefined);
  for (const name of ['core', 'ui', 'next'])
    assert.equal(manifest.dependencies[`@bitakit/${name}`], packageRange(name));
  assert.equal(manifest.devDependencies['@bitakit/cli'], packageRange('cli'));
  assert.equal(manifest.devDependencies['@bitakit/discovery'], packageRange('discovery'));
  assert.deepEqual(manifest.scripts, {
    dev: 'next dev',
    build: 'next build',
    typecheck: 'bitakit generate && next typegen && tsc --noEmit',
  });
  // The scaffold's configuration is wrapped, not replaced, so Tailwind's loader keeps running.
  assert.equal(
    await read(plan.target, 'next.config.ts'),
    scaffoldedNextConfig
      .replace(
        'import type { NextConfig } from "next";',
        'import type { NextConfig } from "next";\nimport { withBitaKit } from \'@bitakit/next/config\';',
      )
      .replace('export default nextConfig;', 'export default withBitaKit(nextConfig);'),
  );
  const layout = await read(plan.target, 'src/app/layout.tsx');
  assert.match(layout, /import \{ BitaKitProvider \} from '@\/bitakit\.gen';/);
  assert.equal(layout.match(/<BitaKitProvider>/g).length, 1);
  assert.doesNotMatch(layout, /BitaKitRuntimeProvider|NuqsAdapter/);
  // The theme script belongs to the Shell; without it the layout stays plain.
  assert.doesNotMatch(layout, /ShellThemeScript|suppressHydrationWarning|<head>/);
  assert.equal(
    await read(plan.target, 'src/app/globals.css'),
    "@layer theme, base, components, utilities;\n@import 'tailwindcss';\n/* Styles of the installed BitaKit packages, generated by discovery. Add your own CSS below. */\n@import '../bitakit.gen.css';\n",
  );
  assert.match(
    await read(plan.target, 'src/app/[...path]/page.tsx'),
    /<PluginPage fallback=\{<PageHeader title="Page not found" \/>\} \/>/,
  );
  await exists(plan.target, 'src/app/page.tsx');
  await missing(plan.target, 'src/app/settings');
  await missing(plan.target, 'src/plugins');
  await missing(plan.target, 'src/configs');
  const rules = await read(plan.target, 'AGENTS.md');
  // Claude Code loads CLAUDE.md, not AGENTS.md; create-next-app writes only the latter.
  assert.equal(await read(plan.target, 'CLAUDE.md'), '@AGENTS.md\n');
  assert.match(rules, /^<!-- next rules -->\n\n<!-- BEGIN:bitakit-agent-rules -->/);
  assert.match(rules, /npx bitakit add plugin <name>/);
  assert.match(rules, /`ui\/pages\/<path>\.tsx`/);
  assert.match(rules, /App-owned routes stay native framework routes in `src\/app`/);
  assert.match(rules, /Never edit generated files: `src\/bitakit\.gen\.\*`/);
  assert.match(rules, /bitakit-app-development\/SKILL\.md/);
  const skill = await read(plan.target, '.agents/skills/bitakit-app-development/SKILL.md');
  assert.match(skill, /^---\nname: bitakit-app-development\n/);
  // The installed copy records the CLI release, so `bitakit init --update-agent-files` can tell
  // an unedited copy from a team's edit.
  assert.match(
    skill,
    /\nmetadata:\n {2}bitakit-version: "[^"]+"\n {2}bitakit-checksum: "[0-9a-f]{64}"\n---\n/,
  );
  assert.equal(await read(plan.target, '.claude/skills/bitakit-app-development/SKILL.md'), skill);
  // The references travel with SKILL.md, so its links resolve in both agent folders.
  for (const folder of ['.agents', '.claude'])
    assert.deepEqual(
      await readSkillFiles(path.join(plan.target, folder, 'skills/bitakit-app-development')),
      await bundledSkillFiles(),
      folder,
    );
  // One screen: the block may change, but it must not grow back past this budget.
  const block = rules.slice(rules.indexOf('<!-- BEGIN:bitakit-agent-rules -->'));
  assert.ok(block.length <= 3200, `agent rules are ${block.length} characters; the budget is 3200`);
  assert.ok(block.split('\n').length <= 40, 'agent rules fit on one screen');
  assert.equal(
    await read(plan.target, '.gitignore'),
    'node_modules/\n\n# Generated by BitaKit discovery\nsrc/bitakit.gen.*\n',
  );
  assert.doesNotMatch(await read(plan.target, 'README.md'), /Todo sample/);
});

test('an existing CLAUDE.md from the scaffold keeps its text and gains the AGENTS.md import', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'app'), { install: false });
  await createApp(plan, {
    run: async (command, args) => {
      await scaffoldNext(command, args);
      await writeFile(path.join(args[1], 'CLAUDE.md'), '# Team rules\n\nUse tabs.\n');
    },
  });
  assert.equal(await read(plan.target, 'CLAUDE.md'), '# Team rules\n\nUse tabs.\n\n@AGENTS.md\n');
});

test('the shell app adds the App Shell, settings, a not-found fallback and the Todos sample', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'app'), { install: false, sample: true });
  await createApp(plan, { run: scaffoldNext });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  for (const name of ['app-preferences', 'shell', 'quick-search'])
    assert.equal(manifest.dependencies[`@bitakit/${name}`], packageRange(name));
  assert.equal(
    manifest.dependencies['@bitakit/shell'],
    packageRange('shell'),
    'layout prop and HeroUI peers',
  );
  assert.match(
    await read(plan.target, 'src/app/(app)/layout.tsx'),
    /<AppShell>\{children\}<\/AppShell>/,
  );
  const shellLayout = await read(plan.target, 'src/app/layout.tsx');
  assert.match(shellLayout, /import \{ ShellThemeScript \} from '@bitakit\/shell';/);
  assert.match(shellLayout, /<html lang="en" suppressHydrationWarning>/);
  assert.match(shellLayout, /<head>\n\s+<ShellThemeScript \/>\n\s+<\/head>\n\s+<body>/);
  assert.equal(shellLayout.match(/<BitaKitProvider>/g).length, 1);
  assert.match(
    await read(plan.target, 'src/app/(app)/[...path]/page.tsx'),
    /<PluginPage fallback=\{<NotFoundPage \/>\} \/>/,
  );
  assert.match(
    await read(plan.target, 'src/app/settings/[[...section]]/page.tsx'),
    /<SettingsRoute \/>/,
  );
  // Next.js error files render Shell's replaceable screens.
  assert.match(
    await read(plan.target, 'src/app/(app)/error.tsx'),
    /export default function Error\(\{ retry \}[\s\S]*<ErrorPage reset=\{retry\} \/>/,
  );
  assert.match(
    await read(plan.target, 'src/app/not-found.tsx'),
    /<AppShell layout="error">\s*<NotFoundPage \/>\s*<\/AppShell>/,
  );
  assert.match(
    await read(plan.target, 'src/configs/shell.ts'),
    /export default defineConfig\(\{[\s\S]*navigationSlot: 'shell\.navigation',[\s\S]*\} satisfies ShellOptions/,
  );
  await missing(plan.target, 'src/app/page.tsx');
  await missing(plan.target, 'src/app/[...path]');
  assert.match(await read(plan.target, 'src/app/(app)/page.tsx'), /Open Todos in the navigation/);
  const todos = (file) => path.join(plan.target, 'src/plugins/todos', file);
  for (const file of [
    'services/list.ts',
    'settings.ts',
    'events.ts',
    'slots/footer.ts',
    'actions/add.ts',
    'actions/remove.ts',
    'actions/clear.ts',
    'actions/open.ts',
    'ui/pages/index.tsx',
  ])
    await access(todos(file));
  // A second plugin listens to todos.changed and fills todos.footer without editing todos.
  const activity = (file) => path.join(plan.target, 'src/plugins/activity', file);
  assert.match(
    await readFile(activity('services/feed.ts'), 'utf8'),
    /events\.on\('todos\.changed'/,
  );
  await access(activity('ui/slots/todos.footer.tsx'));
  assert.match(
    await readFile(todos('ui/pages/index.tsx'), 'utf8'),
    /<PluginSlot name="todos\.footer" \/>/,
  );
  assert.match(await readFile(todos('ui/pages/index.tsx'), 'utf8'), /<Button type="submit" \/>/);
  await assert.rejects(access(todos('pages')));
  assert.match(await readFile(todos('actions/open.ts'), 'utf8'), /href: '\/todos'/);
  assert.match(
    await readFile(todos('ui/pages/index.tsx'), 'utf8'),
    /useServiceState\('todos\.list', \(state\) => state\.todos, \[\]\)/,
  );
  const readme = await read(plan.target, 'README.md');
  assert.match(readme, /Todo sample is a working example in two plugins/);
  assert.match(readme, /`src\/plugins\/<name>\/ui\/pages`/);
  assert.match(readme, /`src\/configs\/shell\.ts`/);
});

test('CLI dry-run does not create files and unsupported framework exits with an error', async (t) => {
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const target = path.join(root, 'app');
  const result = await execa(process.execPath, [
    cli,
    target,
    '--features',
    'quick-search',
    '--sample',
    '--dry-run',
    '--yes',
  ]);
  assert.match(result.stdout, /preferences, shell, quick-search/);
  assert.match(result.stdout, /Todo \(todos \+ activity plugins\)/);
  await missing(root, 'app');
  const plugin = await execa(process.execPath, [
    cli,
    path.join(root, 'widget'),
    '--plugin',
    '--dry-run',
    '--yes',
  ]);
  assert.match(plugin.stdout, /plugin package with a Next\.js playground/);
  await missing(root, 'widget');
  const rejected = await execa(
    process.execPath,
    [cli, target, '--framework', 'unsupported', '--yes'],
    { reject: false },
  );
  assert.notEqual(rejected.exitCode, 0);
  await missing(root, 'app');
});

test('CLI dry-run with . states that the app is created in the existing folder', async (t) => {
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const target = path.join(root, 'here');
  await mkdir(path.join(target, '.git'), { recursive: true });
  await writeFile(path.join(target, 'AGENTS.md'), '# Rules\n');
  const result = await execa(process.execPath, [cli, '.', '--dry-run', '--yes'], { cwd: target });
  assert.match(
    result.stdout,
    /Folder: +existing; the app is created in it, next to \.git, AGENTS\.md/,
  );
  assert.deepEqual(await readdir(target), ['.git', 'AGENTS.md']);
  await writeFile(path.join(target, 'index.html'), '');
  const rejected = await execa(process.execPath, [cli, '.', '--dry-run', '--yes'], {
    cwd: target,
    reject: false,
  });
  assert.notEqual(rejected.exitCode, 0);
  assert.match(rejected.stderr, /also contains index\.html/);
});

// Runs the real create-next-app, which copies its template without network access when it
// does not install.
test('CLI creates the app in the current folder and reports kept files and failures', async (t) => {
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const target = path.join(root, 'here');
  await seed(target, {
    '.git/HEAD': 'ref: refs/heads/main\n',
    'AGENTS.md': '# Team rules\n',
    '.agents/skills/bitakit-app-development/SKILL.md': 'team copy\n',
  });
  const args = ['.', '--yes', '--no-install', '--features', 'none'];
  const { stdout } = await execa(process.execPath, [cli, ...args], { cwd: target });
  assert.match(stdout, /Generating in a temporary folder, then moving it into \S*here\./);
  assert.match(
    stdout,
    /Kept your own \.agents\/skills\/bitakit-app-development; the generated versions were not applied\./,
  );
  assert.doesNotMatch(stdout, /^cd /m);
  assert.match(stdout, /Start a new session so it loads the new AGENTS\.md and skill\./);
  assertMergedRules(
    await read(target, 'AGENTS.md'),
    '# Team rules\n\n<!-- BEGIN:nextjs-agent-rules',
  );
  assert.equal(await read(target, 'CLAUDE.md'), '@AGENTS.md\n');
  await exists(target, 'next.config.ts');
  assert.deepEqual(await readdir(root), ['here']);

  const broken = path.join(root, 'broken');
  await seed(broken, { 'AGENTS.md': '# Team rules\n' });
  const failed = await execa(
    process.execPath,
    [cli, ...args, '--packages-dir', path.join(root, 'missing')],
    { cwd: broken, reject: false },
  );
  assert.notEqual(failed.exitCode, 0);
  assert.match(failed.stderr, /Nothing in \S*broken was changed\./);
  assert.deepEqual(await readdir(broken), ['AGENTS.md']);
  assert.deepEqual((await readdir(root)).sort(), ['broken', 'here']);
});

test('installation failures propagate and leave generated files available for inspection', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'app'));
  await assert.rejects(
    createApp(plan, {
      run: async (command, args) => {
        if (command === 'npm') throw new Error('Registry unavailable');
        await scaffoldNext(command, args);
      },
    }),
    /Registry unavailable/,
  );
  await exists(plan.target, 'package.json');
  await exists(plan.target, 'next.config.ts');
});

test('TanStack apps get the same frame through native file routes and the Vite plugin', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'start'), {
    framework: 'tanstack',
    install: false,
  });
  await createApp(plan, { run: scaffoldStart });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.dependencies['@bitakit/tanstack'], bitakitRange);
  assert.equal(manifest.dependencies['@bitakit/next'], undefined);
  assert.equal(manifest.dependencies['@bitakit/shell'], packageRange('shell'));
  assert.ok(manifest.dependencies['@tanstack/react-start']);
  assert.ok(manifest.devDependencies.tailwindcss);
  assert.deepEqual(manifest.scripts, {
    dev: 'vite dev',
    build: 'vite build',
    typecheck: 'bitakit generate && tsr generate && tsc --noEmit',
  });
  const vite = await read(plan.target, 'vite.config.ts');
  assert.match(vite, /import \{ bitakit \} from '@bitakit\/tanstack\/config';/);
  assert.match(vite, /plugins: \[bitakit\(\), tanstackStart\(\), react\(\), tailwindcss\(\)\]/);
  const rootRoute = await read(plan.target, 'src/routes/__root.tsx');
  assert.match(rootRoute, /import \{ BitaKitProvider \} from '\.\.\/bitakit\.gen';/);
  assert.equal(rootRoute.match(/<BitaKitProvider>/g).length, 1);
  assert.doesNotMatch(rootRoute, /BitaKitRuntimeProvider/);
  assert.match(rootRoute, /import \{ ShellThemeScript \} from '@bitakit\/shell';/);
  assert.match(rootRoute, /<head>\n\s+<HeadContent \/>\n\s+<ShellThemeScript \/>\n\s+<\/head>/);
  // ShellThemeScript sets the color scheme on <html> before hydration, as in the Next template.
  assert.match(rootRoute, /<html lang="en" suppressHydrationWarning>/);
  const appRoute = await read(plan.target, 'src/routes/_app.tsx');
  assert.match(appRoute, /<AppShell>/);
  // Errors and notFound() render Shell's replaceable screens, as in Next.js apps.
  assert.match(
    appRoute,
    /errorComponent: \(\{ reset \}\) => \([\s\S]*<ErrorPage reset=\{reset\} \/>/,
  );
  assert.match(appRoute, /notFoundComponent: \(\) => \([\s\S]*<AppShell layout="error">/);
  assert.match(
    await read(plan.target, 'src/routes/_app.$.tsx'),
    /<PluginPage fallback=\{<NotFoundPage \/>\} \/>/,
  );
  assert.match(await read(plan.target, 'src/routes/settings.$.tsx'), /SettingsRoute/);
  assert.equal(
    await read(plan.target, 'src/styles.css'),
    "@layer theme, base, components, utilities;\n@import 'tailwindcss';\n/* Styles of the installed BitaKit packages, generated by discovery. Add your own CSS below. */\n@import './bitakit.gen.css';\n",
  );
  await missing(plan.target, 'src/routes/index.tsx');
  assert.equal(await read(plan.target, 'CLAUDE.md'), '@AGENTS.md\n');
  assert.equal(
    await read(plan.target, '.claude/skills/bitakit-app-development/SKILL.md'),
    await read(plan.target, '.agents/skills/bitakit-app-development/SKILL.md'),
  );
  await exists(plan.target, '.agents/skills/bitakit-app-development/references/slots.md');
  assert.match(
    await read(plan.target, 'AGENTS.md'),
    /App-owned routes stay native framework routes in `src\/routes`/,
  );
  assert.equal(
    await read(plan.target, '.gitignore'),
    'node_modules/\ndist/\n.env*\n\n# Generated by BitaKit discovery\nsrc/bitakit.gen.*\n',
  );
});

test('a plugin package has the same folders as an app plugin, a headless test and a playground', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'my-notes'), { type: 'plugin', install: false });
  await createProject(plan, { run: scaffoldNext });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.name, 'my-notes');
  assert.deepEqual(manifest.bitakit, { plugin: './plugin', id: 'my-notes', title: 'My notes' });
  assert.deepEqual(manifest.exports, {
    './package.json': './package.json',
    './plugin': { types: './dist/plugin.d.ts', default: './dist/plugin.js' },
  });
  // The guide ships with the package: an agent building an app reads it in node_modules.
  assert.deepEqual(manifest.files, ['dist', 'README.md', 'AGENTS.md', 'CLAUDE.md']);
  assert.deepEqual(manifest.workspaces, ['playground']);
  assert.equal(manifest.dependencies, undefined);
  for (const name of ['@bitakit/core', '@bitakit/ui'])
    assert.equal(manifest.peerDependencies[name], bitakitRange);
  assert.equal(manifest.peerDependencies.react, '^19.0.0');
  // One React: the plugin develops against the playground's exact version.
  assert.equal(manifest.devDependencies.react, '19.2.0');
  assert.equal(manifest.devDependencies['react-dom'], '19.2.0');
  // The README names `bitakit publish`, so the package needs the CLI that has it.
  assert.equal(manifest.devDependencies['@bitakit/cli'], packageRange('cli'));
  assert.equal(manifest.devDependencies['@bitakit/discovery'], packageRange('discovery'));
  assert.equal(manifest.scripts.build, 'bitakit build');
  assert.equal(manifest.scripts.typecheck, 'bitakit build --check');
  assert.equal(manifest.scripts.test, 'node --test tests/*.test.ts');
  assert.equal(manifest.scripts.dev, 'npm run dev --workspace playground');
  const tsconfig = JSON.parse(await read(plan.target, 'tsconfig.json'));
  assert.deepEqual(tsconfig.include, ['src', '.bitakit/plugin.d.ts']);
  assert.equal(tsconfig.compilerOptions.rootDir, 'src');
  const spec = await read(plan.target, 'tests/my-notes.test.ts');
  assert.match(spec, /import \{ mountPlugin \} from '@bitakit\/core\/testing';/);
  assert.match(spec, /const plugin = await mountPlugin\('src'\);/);
  assert.match(spec, /await plugin\.execute\('add', 'First entry'\);/);
  assert.match(spec, /\.list\.state\.get\(\)\.entries;/);
  assert.match(
    spec,
    /plugin\.events\.recorded\.some\(\(event\) => event\.type === 'my-notes\.changed'\)/,
  );
  assert.match(spec, /plugin\.actions\.get\('my-notes\.clear'\)\?\.enabled/);
  for (const file of [
    'services/list.ts',
    'events.ts',
    'actions/add.ts',
    'actions/remove.ts',
    'actions/clear.ts',
    'actions/open.ts',
    'ui/pages/index.tsx',
  ])
    await exists(plan.target, `src/${file}`);
  assert.match(
    await read(plan.target, 'src/actions/add.ts'),
    /services\["my-notes"\]\.list\.add\(input\)/,
  );
  assert.match(await read(plan.target, '.gitignore'), /^node_modules\/\ndist\/\n\.bitakit\/\n/);
  assert.match(
    await read(plan.target, 'AGENTS.md'),
    /^# My notes \(`my-notes`\)\n[\s\S]*the ID "my-notes"[\s\S]*`src\/ui\/pages\/<path>\.tsx`/,
  );
  assert.equal(await read(plan.target, 'CLAUDE.md'), '@AGENTS.md\n');
  const readme = await read(plan.target, 'README.md');
  assert.match(readme, /npm install my-notes/);
  // The marketplace page has its folder from the start; `files` keeps it out of the npm package.
  await exists(plan.target, 'marketplace/screenshots/.gitkeep');
  assert.match(readme, /npm run shots +# the pictures/);
  assert.match(readme, /npm run page:check +# what the page still lacks/);
  assert.match(readme, /\| `shots\.json` \| The scenes to photograph/);
  assert.match(readme, /npx bitakit publish --dry-run/);
  assert.match(readme, /\| `screenshots\/` \| Pictures, shown in file-name order/);
  assert.match(readme, /BITAKIT_MARKETPLACE_TOKEN/);
  assert.match(readme, /npx bitakit login/);
  assert.match(
    await read(plan.target, 'AGENTS.md'),
    /`marketplace\/` is this plugin's marketplace page[\s\S]*`npm run shots` takes the pictures[\s\S]*Never write a screenshot script[\s\S]*without `--dry-run` only\s+when the user asks/,
  );

  const playground = path.join(plan.target, 'playground');
  const playgroundManifest = JSON.parse(await read(playground, 'package.json'));
  assert.equal(playgroundManifest.name, 'my-notes-playground');
  assert.equal(playgroundManifest.private, true);
  assert.equal(playgroundManifest.dependencies['@bitakit/devtools'], bitakitRange);
  assert.equal(playgroundManifest.dependencies['@bitakit/shell'], packageRange('shell'));
  assert.equal(playgroundManifest.overrides, undefined);
  assert.equal(
    await read(playground, 'bitakit.config.ts'),
    "import { defineBitaKit } from '@bitakit/discovery';\n\n// Discover the plugin straight from ../src, so edits reload instantly.\nexport default defineBitaKit({ plugins: { include: { \"my-notes\": '../src' } } });\n",
  );
  assert.match(
    await read(playground, 'src/app/(app)/page.tsx'),
    /import \{ Inspector \} from '@bitakit\/devtools';[\s\S]*<Inspector plugin="my-notes" \/>/,
  );
  assert.match(await read(playground, 'src/app/layout.tsx'), /<BitaKitProvider>/);
  assert.match(
    await read(playground, 'next.config.ts'),
    /export default withBitaKit\(nextConfig\);/,
  );
  await exists(playground, 'src/app/(app)/[...path]/page.tsx');
  await missing(playground, 'src/plugins');
});

test('a TanStack playground opens the Inspector on its index route', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'start-notes'), {
    type: 'plugin',
    framework: 'tanstack',
    install: false,
  });
  await createProject(plan, { run: scaffoldStart });
  const playground = path.join(plan.target, 'playground');
  assert.equal(
    await read(playground, 'src/routes/_app.index.tsx'),
    "import { createFileRoute } from '@tanstack/react-router';\nimport { Inspector } from '@bitakit/devtools';\n\nexport const Route = createFileRoute('/_app/')({ component: () => <Inspector plugin=\"start-notes\" /> });\n",
  );
  assert.match(await read(playground, 'bitakit.config.ts'), /"start-notes": '\.\.\/src'/);
  // The sample data is the playground's, whatever framework it runs on.
  assert.match(
    await read(playground, 'src/setup.ts'),
    /actionId: 'start-notes\.open'[\s\S]*const list = services\["start-notes"\]\.list;/,
  );
  assert.match(await read(playground, 'vite.config.ts'), /bitakit\(\)/);
  assert.match(await read(plan.target, 'README.md'), /A TanStack Start app to try the plugin in/);
  assert.equal(JSON.parse(await read(plan.target, 'package.json')).devDependencies.react, '19.2.0');
});

test("a plugin package's manifest has what npm and the marketplace show, and nothing made up", async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'my-notes'), { type: 'plugin', install: false });
  assert.equal(plan.name, 'my-notes');
  assert.equal(plan.pluginId, 'my-notes');
  assert.equal(plan.summary, undefined);
  await createProject(plan, { run: scaffoldNext });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  // Without --summary the placeholder stays, and the page check names it (`summary-default`).
  assert.equal(manifest.description, 'My notes plugin for BitaKit apps.');
  assert.deepEqual(manifest.keywords, ['bitakit', 'bitakit-plugin', 'my-notes']);
  for (const key of ['repository', 'homepage', 'publishConfig', 'author', 'bugs'])
    assert.equal(manifest[key], undefined, key);
  assert.deepEqual(manifest.scripts, {
    dev: 'npm run dev --workspace playground',
    build: 'bitakit build',
    typecheck: 'bitakit build --check',
    test: 'node --test tests/*.test.ts',
    prepublishOnly: 'bitakit build',
    shots: 'bitakit marketplace shots',
    'page:check': 'bitakit marketplace check',
  });
  // The browser `bitakit marketplace shots` photographs the playground with.
  assert.equal(manifest.devDependencies.playwright, playwrightVersion);
  // The commands the scripts and the closing message name need the CLI that has them: at least
  // the one the generator itself was released with.
  const own = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.devDependencies['@bitakit/cli'], own.dependencies['@bitakit/cli']);
  assert.match(manifest.devDependencies['@bitakit/cli'], /^\^\d+\.\d+\.\d+$/);
});

test('--plugin theme ships one theme file and a playground that offers it, and no sample feature', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'ocean-theme'), {
    type: 'plugin',
    sort: 'theme',
    install: false,
  });
  assert.equal(plan.sort, 'theme');
  await createProject(plan, { run: scaffoldNext });
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.deepEqual(manifest.workspaces, ['playground']);
  assert.deepEqual(manifest.scripts, {
    dev: 'npm run dev --workspace playground',
    build: 'bitakit build',
    typecheck: 'bitakit build --check',
    prepublishOnly: 'bitakit build',
    shots: 'bitakit marketplace shots',
    'page:check': 'bitakit marketplace check',
  });
  // A theme has no code of its own: only the generated entry imports Core.
  assert.deepEqual(manifest.peerDependencies, { '@bitakit/core': bitakitRange });
  assert.equal(manifest.devDependencies['@bitakit/ui'], undefined);
  assert.equal(manifest.devDependencies.playwright, playwrightVersion);
  const theme = JSON.parse(await read(plan.target, 'src/themes/ocean-theme.json'));
  assert.equal(theme.id, 'ocean-theme');
  assert.equal(theme.name, 'Ocean theme');
  assert.ok(theme.light.background && theme.dark.background);
  for (const file of ['src/services', 'src/actions', 'src/ui', 'src/events.ts', 'tests'])
    await missing(plan.target, file);
  // The playground needs no sample data: Settings → Themes shows the theme.
  await missing(plan.target, 'playground/src/setup.ts');
  assert.match(
    await read(plan.target, 'playground/bitakit.config.ts'),
    /"ocean-theme": '\.\.\/src'/,
  );
  // Its page is a theme's from the start: the pictures are of Settings → Themes.
  const { scenes } = JSON.parse(await read(plan.target, 'marketplace/shots.json'));
  assert.equal(scenes[0].path, '/settings/theme');
  assert.match(JSON.stringify(scenes[0].steps), /Ocean theme/);
  assert.match(await read(plan.target, 'marketplace/README.md'), /\| Themes \| [^\n]*Ocean theme/);
  const guide = await read(plan.target, 'AGENTS.md');
  assert.match(guide, /^# Ocean theme \(`ocean-theme`\)\n\nOne BitaKit plugin that ships a theme/);
  assert.match(
    guide,
    /Settings →\nThemes offers "Ocean theme" \(`plugin:ocean-theme:ocean-theme`\)/,
  );
  assert.match(guide, /`src\/themes\/<id>\.json` is one theme/);
  assert.doesNotMatch(guide, /tests\/|sample data|src\/services/);
  const readme = await read(plan.target, 'README.md');
  assert.match(readme, /A \[BitaKit\]\([^)]+\) theme\. Apps with the App Shell/);
  assert.match(readme, /npm run shots +# the pictures/);
  assert.doesNotMatch(readme, /npm test/);
});

test('--plugin skill ships one SKILL.md and no playground, sample feature or pictures', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'billing-guide'), {
    type: 'plugin',
    sort: 'skill',
    install: false,
  });
  const calls = [];
  await createProject(plan, {
    run: async (command, args, cwd) => {
      calls.push([command, ...args]);
      await scaffoldNext(command, args, cwd);
    },
  });
  // No playground: nothing is scaffolded.
  assert.deepEqual(calls, []);
  await missing(plan.target, 'playground');
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.workspaces, undefined);
  assert.deepEqual(manifest.scripts, {
    build: 'bitakit build',
    typecheck: 'bitakit build --check',
    prepublishOnly: 'bitakit build',
    shots: 'bitakit marketplace shots',
    'page:check': 'bitakit marketplace check',
  });
  assert.deepEqual(manifest.peerDependencies, { '@bitakit/core': bitakitRange });
  for (const name of ['playwright', 'react', '@bitakit/ui', '@types/react'])
    assert.equal(manifest.devDependencies[name], undefined, name);
  assert.match(
    await read(plan.target, 'src/skills/billing-guide/SKILL.md'),
    /^---\nname: billing-guide\ndescription: /,
  );
  for (const file of ['src/services', 'src/actions', 'src/ui', 'tests'])
    await missing(plan.target, file);
  // A skill has no screen: its page starts without scenes.
  assert.deepEqual(JSON.parse(await read(plan.target, 'marketplace/shots.json')), { scenes: [] });
  const guide = await read(plan.target, 'AGENTS.md');
  assert.match(
    guide,
    /ships the agent skill `billing-guide`\. In the app,\n`npx bitakit init --update-agent-files` copies it/,
  );
  assert.match(guide, /no playground: a skill has no screen/);
  const readme = await read(plan.target, 'README.md');
  assert.match(readme, /An agent skill for apps built with/);
  assert.doesNotMatch(readme, /npm run dev|npm run shots +#/);
  // The package's own skill and BitaKit's two are apart.
  await exists(plan.target, '.agents/skills/bitakit-app-development/SKILL.md');
  await missing(plan.target, '.agents/skills/billing-guide');
});

test('--plugin takes feature, theme or skill; a skill package needs a plugin ID that is a skill name', async (t) => {
  const root = await workspace(t);
  await assert.rejects(
    planProject(path.join(root, 'x'), { type: 'plugin', sort: 'layout' }),
    /--plugin takes feature, theme, skill or nothing \(a feature\); "layout" is none of them\. The directory comes first: create-app <directory> --plugin theme\./,
  );
  await assert.rejects(
    planProject(path.join(root, `guide-${'x'.repeat(64)}`), { type: 'plugin', sort: 'skill' }),
    /Invalid skill name\. A skill name has at most 64 characters\. The skill is named like the plugin ID/,
  );
  await assert.rejects(
    planProject(path.join(root, 'app'), { sort: 'theme' }),
    /--plugin theme creates a plugin package; it cannot make an app\./,
  );
  assert.equal((await planProject(path.join(root, 'notes'), { type: 'plugin' })).sort, 'feature');

  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const dry = (...args) =>
    execa(process.execPath, [cli, ...args, '--dry-run', '--yes'], { cwd: root, reject: false });
  assert.match(
    (await dry('ocean', '--plugin', 'theme')).stdout,
    /Type: +theme package with a Next\.js playground/,
  );
  assert.match(
    (await dry('guide', '--plugin', 'skill')).stdout,
    /Type: +agent skill package \(no playground\)/,
  );
  assert.match(
    (await dry('notes', '--plugin')).stdout,
    /Type: +plugin package with a Next\.js playground/,
  );
  // The directory comes first: a directory after --plugin is read as what the package ships.
  const swapped = await dry('--plugin', 'notes');
  assert.notEqual(swapped.exitCode, 0);
  assert.match(swapped.stderr, /"notes" is none of them\. The directory comes first/);
  await missing(root, 'ocean');
});

test("the generator's Playwright is the release this repository runs its browser checks with", () => {
  const preview = JSON.parse(
    readFileSync(new URL('../../../apps/todo-preview/package.json', import.meta.url), 'utf8'),
  );
  assert.equal(playwrightVersion, preview.devDependencies['@playwright/test']);
});

test('a plugin package starts its marketplace page with the files `bitakit marketplace init` writes', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'my-notes'), { type: 'plugin', install: false });
  await createProject(plan, { run: scaffoldNext });
  assert.deepEqual(JSON.parse(await read(plan.target, 'marketplace/listing.json')), {
    title: 'My notes',
    summary: 'My notes plugin for BitaKit apps.',
  });
  assert.deepEqual(JSON.parse(await read(plan.target, 'marketplace/shots.json')), {
    scenes: [{ name: 'overview', path: '/my-notes' }],
  });
  assert.equal(await read(plan.target, 'marketplace/screenshots/.gitkeep'), '');
  const page = await read(plan.target, 'marketplace/README.md');
  assert.match(page, /^# My notes\n/);
  assert.match(page, /!\[[^\]]+\]\(screenshots\/01-overview-laptop\.png\)/);
  for (const section of ['What you get', 'How to use it', 'Good to know', 'Support'])
    assert.match(page, new RegExp(`^## ${section}$`, 'm'));
  // The generated table is filled from the package's own source.
  assert.match(
    page,
    /<!-- BEGIN:bitakit-provides -->[\s\S]*\| Pages \| `\/my-notes` \|[\s\S]*`my-notes\.add` \(Add entry\)[\s\S]*\| Services \| `my-notes\.list` \|[\s\S]*\| Events \| `my-notes\.changed` \|[\s\S]*<!-- END:bitakit-provides -->/,
  );

  // Both skills, for every agent that reads one of the two folders.
  for (const folder of ['.agents/skills', '.claude/skills']) {
    assert.match(
      await read(plan.target, `${folder}/bitakit-app-development/SKILL.md`),
      /^---\nname: bitakit-app-development\n/,
    );
    assert.match(
      await read(plan.target, `${folder}/bitakit-plugin-publishing/SKILL.md`),
      /^---\nname: bitakit-plugin-publishing\n/,
    );
  }
  // The marketplace's MCP server; the publisher key comes from the environment, never a file.
  assert.deepEqual(JSON.parse(await read(plan.target, '.mcp.json')), {
    mcpServers: {
      'bitakit-marketplace': {
        type: 'http',
        url: 'https://marketplace.bitakit.app/mcp',
        headers: { Authorization: 'Bearer ${BITAKIT_MARKETPLACE_TOKEN:-}' },
      },
    },
  });

  // One function writes the page for a new package and for one that joins later: it finds
  // nothing to add to a package the generator made.
  const again = await initMarketplacePage({ cwd: plan.target });
  assert.equal(again.ok, true);
  assert.equal(again.sort, 'feature');
  assert.deepEqual(again.created, []);
  assert.deepEqual(again.updated, []);
  for (const file of [
    'marketplace/listing.json',
    'marketplace/README.md',
    'marketplace/shots.json',
    'marketplace/screenshots/.gitkeep',
    '.mcp.json',
    'package.json',
  ])
    assert.ok(again.kept.includes(file), file);
});

test("the package's AGENTS.md serves the apps that install it and names both skills and every add kind", async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'my-notes'), { type: 'plugin', install: false });
  await createProject(plan, { run: scaffoldNext });
  const guide = await read(plan.target, 'AGENTS.md');
  // The part for an app that installs the package comes first and lists what it adds, by ID.
  const [forApps, forPackage] = guide.split('<!-- BEGIN:bitakit-agent-rules -->');
  assert.match(forApps, /node_modules\/my-notes\/AGENTS\.md/);
  assert.match(forApps, /^## In an app that installs this package$/m);
  assert.match(forApps, /^- Pages: `\/my-notes`$/m);
  assert.match(
    forApps,
    /^- Actions: `my-notes\.add` \(Add entry\), `my-notes\.clear` \(Clear all\), `my-notes\.open` \(My notes\), `my-notes\.remove` \(Remove\)$/m,
  );
  assert.match(forApps, /^- Services: `my-notes\.list`$/m);
  assert.match(forApps, /^- Events: `my-notes\.changed`$/m);
  assert.doesNotMatch(forApps, /^- Settings:/m);
  assert.match(forApps, /<Action id="my-notes\.add">/);
  assert.match(forApps, /useServiceState\('my-notes\.list', \.\.\.\)/);
  assert.match(forApps, /useEvent\('my-notes\.changed', \.\.\.\)/);
  assert.match(forApps, /actionId: 'my-notes\.open'/);

  // The part for work on the package is the managed block.
  assert.match(forPackage, /^\n\n## Working on this package\n/);
  assert.match(forPackage, /<!-- END:bitakit-agent-rules -->\n$/);
  assert.equal(guide.match(/BEGIN:bitakit-agent-rules/g).length, 1);
  // Every kind the CLI adds, read from the CLI, so a new kind reaches the guide by itself.
  assert.ok(contributionKinds.length > 10);
  const kinds = /npx bitakit add <kind> <name>`\. The kinds: (.+)\.$/m.exec(forPackage)[1];
  assert.equal(kinds, contributionKinds.map((kind) => `\`${kind}\``).join(', '));
  for (const skill of ['bitakit-app-development', 'bitakit-plugin-publishing'])
    assert.match(forPackage, new RegExp(`\`${skill}\``));
  assert.match(forPackage, /`playground\/src\/setup\.ts` seeds sample data/);
  assert.match(forPackage, /`npm run page:check` lists what the page still lacks/);
  assert.match(forPackage, /`npx bitakit publish --dry-run`\s+shows the listing/);
  assert.match(forPackage, /A key never\s+goes into a file\./);
  // Commands that do not exist yet are not named anywhere in the package.
  for (const file of ['AGENTS.md', 'README.md', 'playground/src/setup.ts'])
    assert.doesNotMatch(await read(plan.target, file), /marketplace (cover|icon)\b/, file);
});

test('the playground starts with invented sample data, so no page is photographed empty', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'my-notes'), { type: 'plugin', install: false });
  await createProject(plan, { run: scaffoldNext });
  const setup = await read(plan.target, 'playground/src/setup.ts');
  assert.match(setup, /^import type \{ Setup \} from '@bitakit\/core';\n/);
  assert.match(
    setup,
    /const sampleEntries = \['Plan the first release', 'Write the page text', 'Take the pictures'\];/,
  );
  // The navigation placement stays; the data is added once, at start, to an empty list only.
  assert.match(setup, /slot: 'shell\.navigation', actionId: 'my-notes\.open'/);
  assert.match(
    setup,
    /const list = services\["my-notes"\]\.list;\n  if \(list\.state\.get\(\)\.entries\.length === 0\)\n    list\.state\.set\(\{ entries: sampleEntries\.map\(\(title, index\) => \(\{ id: index \+ 1, title \}\)\) \}\);/,
  );
  // The seeded entries have the shape the package's own service keeps.
  assert.match(
    await read(plan.target, 'src/services/list.ts'),
    /export type Entry = \{ id: number; title: string \};[\s\S]*store<\{ entries: Entry\[\] \}>\(\{ entries: \[\] \}\)/,
  );
  // No mail address, link or key in the sample data.
  assert.doesNotMatch(setup, /[\w.]+@[\w-]+\.\w+|https?:\/\/|token|secret|password/i);
  assert.match(
    await read(plan.target, 'README.md'),
    /`playground\/src\/setup\.ts` holds its sample data/,
  );
});

test('--name, --summary, --repository and --homepage describe the package; the folder keeps its name', async (t) => {
  const root = await workspace(t);
  const plan = await planProject(path.join(root, 'badge'), {
    type: 'plugin',
    install: false,
    name: '@acme/price-badge',
    summary: '  Show a price in the currency each visitor chose.  ',
    repository: 'github:acme/price-badge',
    homepage: 'https://example.com/price-badge',
  });
  assert.equal(plan.target, path.join(root, 'badge'));
  assert.equal(plan.name, '@acme/price-badge');
  assert.equal(plan.pluginId, 'price-badge');
  assert.equal(plan.summary, 'Show a price in the currency each visitor chose.');
  // The plan is planned again right before writing and stays the same.
  assert.deepEqual(await planProject(plan.target, plan), plan);
  await createProject(plan, { run: scaffoldNext });

  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.name, '@acme/price-badge');
  assert.equal(manifest.description, 'Show a price in the currency each visitor chose.');
  assert.deepEqual(manifest.keywords, ['bitakit', 'bitakit-plugin', 'price-badge']);
  assert.equal(manifest.repository, 'github:acme/price-badge');
  assert.equal(manifest.homepage, 'https://example.com/price-badge');
  assert.deepEqual(manifest.bitakit, {
    plugin: './plugin',
    id: 'price-badge',
    title: 'Price badge',
  });
  // npm publishes a scoped package privately unless the package says otherwise.
  assert.deepEqual(manifest.publishConfig, { access: 'public' });
  // The summary is the listing's too, so the page does not start with the placeholder.
  assert.deepEqual(JSON.parse(await read(plan.target, 'marketplace/listing.json')), {
    title: 'Price badge',
    summary: 'Show a price in the currency each visitor chose.',
  });
  assert.deepEqual(JSON.parse(await read(plan.target, 'marketplace/shots.json')), {
    scenes: [{ name: 'overview', path: '/price-badge' }],
  });
  await exists(plan.target, 'tests/price-badge.test.ts');
  assert.match(
    await read(plan.target, 'src/actions/add.ts'),
    /services\["price-badge"\]\.list\.add\(input\)/,
  );
  assert.match(await read(plan.target, 'README.md'), /^# @acme\/price-badge\n/);
  assert.match(await read(plan.target, 'README.md'), /npm install @acme\/price-badge`/);
  const guide = await read(plan.target, 'AGENTS.md');
  assert.match(guide, /^# Price badge \(`@acme\/price-badge`\)\n/);
  assert.match(guide, /node_modules\/@acme\/price-badge\/AGENTS\.md/);
  const playground = path.join(plan.target, 'playground');
  assert.equal(
    JSON.parse(await read(playground, 'package.json')).name,
    '@acme/price-badge-playground',
  );
  assert.match(await read(playground, 'bitakit.config.ts'), /"price-badge": '\.\.\/src'/);
  assert.match(await read(playground, 'src/setup.ts'), /services\["price-badge"\]\.list/);
});

test('package options are refused for an app, and a name whose plugin ID an app could not use', async (t) => {
  const root = await workspace(t);
  const at = (folder) => path.join(root, folder);
  // An app is named by its folder and described in its own files.
  await assert.rejects(
    planProject(at('app'), { name: '@acme/app' }),
    /^Error: --name describes a plugin package; use it with --plugin\. An app takes its name from its folder\.$/,
  );
  for (const option of ['summary', 'repository', 'homepage'])
    await assert.rejects(
      planProject(at('app'), { [option]: 'https://example.com' }),
      new RegExp(`^Error: --${option} describes a plugin package; use it with --plugin\\.$`),
    );
  // An app's plan carries its folder name; planning it again is not a rename.
  const app = await planProject(at('app'), { install: false });
  assert.equal(app.pluginId, undefined);
  assert.deepEqual(await planProject(app.target, app), app);

  await assert.rejects(
    planProject(at('widget'), { type: 'plugin', name: 'Price Badge' }),
    /^Error: Invalid package name "Price Badge": /,
  );
  for (const homepage of ['example.com/docs', 'ftp://example.com', 'mailto:someone'])
    await assert.rejects(
      planProject(at('widget'), { type: 'plugin', homepage }),
      /^Error: --homepage takes a web address such as https:\/\/example\.com\/docs\.$/,
    );
  // Nothing given is nothing written, also for blank text.
  const blank = await planProject(at('widget'), {
    type: 'plugin',
    summary: '  ',
    repository: '',
    homepage: ' ',
  });
  for (const key of ['summary', 'repository', 'homepage']) assert.equal(blank[key], undefined);

  // The paths apps own: the same list `bitakit add plugin` refuses.
  assert.deepEqual([...reservedPluginNames].sort(), ['api', 'login', 'register', 'settings']);
  for (const id of reservedPluginNames)
    await assert.rejects(
      planProject(at(id), { type: 'plugin' }),
      new RegExp(
        `^Error: The plugin ID "${id}" is reserved for app routes \\(.*\\)\\. The plugin ID comes from the package name "${id}"; choose another name\\.$`,
      ),
    );
  await assert.rejects(
    planProject(at('widget'), { type: 'plugin', name: '@acme/bitakit-plugin-settings' }),
    /The plugin ID "settings" is reserved for app routes .* from the package name "@acme\/bitakit-plugin-settings"/,
  );
  // A valid npm name that is no plugin name.
  await assert.rejects(
    planProject(at('9lives'), { type: 'plugin' }),
    /^Error: Invalid plugin ID "9lives"\. Use lowercase letters and digits.* The plugin ID comes from the package name "9lives"; choose another name\.$/,
  );
  // The same folder is fine once the package is named apart from it.
  assert.equal(
    (await planProject(at('settings'), { type: 'plugin', name: '@acme/site-settings' })).pluginId,
    'site-settings',
  );
  // An app may be called what a plugin may not.
  assert.equal((await planProject(at('settings'), {})).name, 'settings');
  assert.deepEqual(await readdir(root), []);
});

test('CLI --plugin takes the package options, shows them and names the next commands', async (t) => {
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const options = [
    '--plugin',
    '--yes',
    '--name',
    '@acme/price-badge',
    '--summary',
    'Show a price in the currency each visitor chose.',
    '--repository',
    'github:acme/price-badge',
    '--homepage',
    'https://example.com/price-badge',
  ];
  const planned = await execa(process.execPath, [cli, 'badge', ...options, '--dry-run'], {
    cwd: root,
  });
  assert.match(planned.stdout, /Type: +plugin package with a Next\.js playground/);
  assert.match(planned.stdout, /Package: +@acme\/price-badge \(plugin ID "price-badge"\)/);
  assert.match(planned.stdout, /Summary: +Show a price in the currency each visitor chose\./);
  await missing(root, 'badge');

  // An app refuses them, and a reserved plugin ID stops before anything is written.
  const forApp = await execa(process.execPath, [cli, 'app', '--yes', '--summary', 'Words'], {
    cwd: root,
    reject: false,
  });
  assert.notEqual(forApp.exitCode, 0);
  assert.match(forApp.stderr, /--summary describes a plugin package; use it with --plugin\./);
  const reserved = await execa(process.execPath, [cli, 'settings', '--plugin', '--yes'], {
    cwd: root,
    reject: false,
  });
  assert.notEqual(reserved.exitCode, 0);
  assert.match(reserved.stderr, /The plugin ID "settings" is reserved for app routes/);
  const starter = await execa(
    process.execPath,
    [cli, 'app', '--yes', '--starter', 'acme/blog', '--name', '@acme/blog'],
    { cwd: root, reject: false },
  );
  assert.notEqual(starter.exitCode, 0);
  assert.match(starter.stderr, /--name/);
  assert.deepEqual(await readdir(root), []);

  // Runs the real create-next-app for the playground; it needs no network without installing.
  const { stdout } = await execa(process.execPath, [cli, 'badge', ...options, '--no-install'], {
    cwd: root,
  });
  assert.match(
    stdout,
    /Its marketplace page is started in marketplace\/\. When the feature works:\nnpx bitakit marketplace shots +take the pictures at the standard sizes\nnpx bitakit marketplace check +see what the page still lacks\nnpx bitakit publish --dry-run +see the listing; sends nothing\n/,
  );
  assert.doesNotMatch(stdout, /marketplace (cover|icon)\b/);
  const target = path.join(root, 'badge');
  const manifest = JSON.parse(await read(target, 'package.json'));
  assert.equal(manifest.name, '@acme/price-badge');
  assert.equal(manifest.description, 'Show a price in the currency each visitor chose.');
  assert.equal(manifest.repository, 'github:acme/price-badge');
  assert.equal(manifest.homepage, 'https://example.com/price-badge');
  assert.deepEqual(manifest.publishConfig, { access: 'public' });
  assert.equal(
    JSON.parse(await read(target, 'marketplace/listing.json')).summary,
    'Show a price in the currency each visitor chose.',
  );
  await exists(target, '.mcp.json');
  await exists(target, '.claude/skills/bitakit-plugin-publishing/SKILL.md');
  await exists(target, 'playground/src/setup.ts');
});

test('a plugin package created in an existing folder brings its page, skills and MCP address along', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'my-notes');
  await seed(target, { '.git/HEAD': 'ref: refs/heads/main\n', 'AGENTS.md': '# Team rules\n' });
  const plan = await planProject(target, { type: 'plugin', install: false });
  assert.deepEqual(plan.existing, ['.git', 'AGENTS.md']);
  await createProject(plan, { run: scaffoldNext });
  // The team's text stays first; both parts of the generated guide follow, the block once.
  const guide = await read(target, 'AGENTS.md');
  assert.ok(guide.startsWith('# Team rules\n\n# My notes (`my-notes`)\n'), guide.slice(0, 80));
  assert.match(guide, /^## In an app that installs this package$/m);
  assert.equal(guide.match(/BEGIN:bitakit-agent-rules/g).length, 1);
  assert.equal(await read(target, '.git/HEAD'), 'ref: refs/heads/main\n');
  for (const file of [
    'marketplace/listing.json',
    'marketplace/README.md',
    'marketplace/shots.json',
    'marketplace/screenshots/.gitkeep',
    '.mcp.json',
    '.agents/skills/bitakit-app-development/SKILL.md',
    '.agents/skills/bitakit-plugin-publishing/SKILL.md',
    '.claude/skills/bitakit-app-development/SKILL.md',
    '.claude/skills/bitakit-plugin-publishing/SKILL.md',
    'playground/src/setup.ts',
  ])
    await exists(target, file);
  assert.equal(
    JSON.parse(await read(target, 'package.json')).scripts.shots,
    'bitakit marketplace shots',
  );
  assert.deepEqual(await readdir(root), ['my-notes']);
});

test("a folder's own .mcp.json keeps its servers and gains the marketplace's", async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'my-notes');
  const own = { mcpServers: { docs: { command: 'npx', args: ['-y', 'docs-mcp'] } } };
  await seed(target, { '.mcp.json': `${JSON.stringify(own, null, 2)}\n` });
  const plan = await planProject(target, { type: 'plugin', install: false });
  assert.deepEqual(plan.existing, ['.mcp.json']);
  await createProject(plan, { run: scaffoldNext });
  const servers = JSON.parse(await read(target, '.mcp.json')).mcpServers;
  assert.deepEqual(Object.keys(servers), ['docs', 'bitakit-marketplace']);
  assert.deepEqual(servers.docs, own.mcpServers.docs);
  assert.equal(servers['bitakit-marketplace'].url, 'https://marketplace.bitakit.app/mcp');

  // A file that cannot be merged (no JSON object, a comment, a trailing comma) stays as it is,
  // and the result says so: the generated version was not applied.
  const unmergeable = {
    array: '[]',
    comment: '{\n  // our servers\n  "mcpServers": {}\n}\n',
    'trailing comma': '{ "mcpServers": { "docs": { "command": "npx" }, } }',
    'servers that are no object': '{ "mcpServers": [] }',
  };
  for (const [name, content] of Object.entries(unmergeable)) {
    const other = path.join(root, `other-${Object.keys(unmergeable).indexOf(name)}`);
    await seed(other, { '.mcp.json': content });
    const { kept } = await createProject(
      await planProject(other, { type: 'plugin', install: false }),
      { run: scaffoldNext },
    );
    assert.deepEqual(kept, ['.mcp.json'], name);
    assert.equal(await read(other, '.mcp.json'), content, name);
  }
});

test('a generated .mcp.json that is no object with servers never breaks or spoils the merge', async (t) => {
  const root = await workspace(t);
  const own = '{ "mcpServers": { "mine": { "command": "node" } } }';
  // What a template or a starter could bring along.
  const generated = {
    comment:
      '{\n  // the starter\'s servers\n  "mcpServers": { "docs": { "command": "npx" } }\n}\n',
    null: 'null',
    'servers in a list': '{ "mcpServers": ["x"] }',
    'servers as text': '{ "mcpServers": "docs" }',
    'no servers': '{ "servers": { "docs": {} } }',
    'not JSON': 'mcpServers:',
  };
  for (const [name, content] of Object.entries(generated)) {
    const target = path.join(root, `folder-${Object.keys(generated).indexOf(name)}`);
    await seed(target, { '.mcp.json': own });
    const kept = await createInExistingFolder(target, (staged) =>
      seed(staged, { '.mcp.json': content, 'package.json': '{}', 'zz-last.txt': 'x' }),
    );
    // The folder's own file is kept byte for byte and reported; everything else moved in.
    assert.deepEqual(kept, ['.mcp.json'], name);
    assert.equal(await read(target, '.mcp.json'), own, name);
    assert.deepEqual((await readdir(target)).sort(), ['.mcp.json', 'package.json', 'zz-last.txt']);
  }
  // A generated file as the generator writes it still merges, and is not reported as kept.
  const fine = path.join(root, 'fine');
  await seed(fine, { '.mcp.json': own });
  const kept = await createInExistingFolder(fine, (staged) =>
    seed(staged, { '.mcp.json': '{ "mcpServers": { "docs": { "command": "npx" } } }' }),
  );
  assert.deepEqual(kept, []);
  assert.deepEqual(Object.keys(JSON.parse(await read(fine, '.mcp.json')).mcpServers), [
    'mine',
    'docs',
  ]);
});

test('local tarballs replace every @bitakit dependency, including dev tools', async (t) => {
  const root = await workspace(t);
  const tarballs = path.join(root, 'tarballs');
  await mkdir(tarballs);
  for (const name of ['core', 'ui', 'next', 'cli'])
    await writeFile(path.join(tarballs, `bitakit-${name}-0.2.0.tgz`), '');
  const target = path.join(root, 'app');
  await mkdir(target);
  await writeFile(
    path.join(target, 'package.json'),
    JSON.stringify({
      dependencies: {
        '@bitakit/core': '^0.2.0',
        '@bitakit/ui': '^0.2.0',
        '@bitakit/next': '^0.2.0',
      },
      devDependencies: { '@bitakit/cli': '^0.2.0' },
    }),
  );
  await useLocalPackages(target, tarballs);
  const manifest = JSON.parse(await read(target, 'package.json'));
  assert.equal(
    manifest.devDependencies['@bitakit/cli'],
    `file:${path.join(tarballs, 'bitakit-cli-0.2.0.tgz')}`,
  );
  assert.equal(
    manifest.overrides['@bitakit/core'],
    `file:${path.join(tarballs, 'bitakit-core-0.2.0.tgz')}`,
  );
  await writeFile(
    path.join(target, 'package.json'),
    JSON.stringify({ dependencies: { '@bitakit/shell': '^0.2.0' } }),
  );
  await assert.rejects(
    useLocalPackages(target, tarballs),
    /Missing npm tarball for @bitakit\/shell/,
  );
});

/** A template folder: `bitakit.template.json` with `manifest`, plus `files` (path → content). */
async function templateFolder(root, manifest, files = {}) {
  const directory = path.join(root, 'template');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'bitakit.template.json'), JSON.stringify(manifest));
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
    await writeFile(path.join(directory, file), content);
  }
  return directory;
}

test('a template adds its files, packages and environment names and wins over starter files', async (t) => {
  const root = await workspace(t);
  const template = await templateFolder(
    root,
    {
      name: 'Notes starter',
      frameworks: ['next'],
      features: ['shell'],
      dependencies: { 'notes-client': '^1.0.0', next: '0.0.1' },
      env: { NOTES_URL: 'https://notes.example' },
      next: ['Fill in NOTES_URL in .env.local.'],
    },
    {
      'src/plugins/notes/plugin.config.ts': "export default { id: 'notes' };\n",
      'src/app/(app)/page.tsx': 'export default function Home() { return null; }\n',
    },
  );
  const plan = await planProject(path.join(root, 'app'), { template, install: false });
  assert.equal(plan.template.name, 'Notes starter');
  assert.deepEqual(plan.template.next, ['Fill in NOTES_URL in .env.local.']);
  await createProject(plan, { run: scaffoldNext });

  assert.match(await read(plan.target, 'src/plugins/notes/plugin.config.ts'), /id: 'notes'/);
  assert.equal(
    await read(plan.target, 'src/app/(app)/page.tsx'),
    'export default function Home() { return null; }\n',
    'the template replaces the generated home page',
  );
  await missing(plan.target, 'bitakit.template.json');
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  assert.equal(manifest.dependencies['notes-client'], '^1.0.0');
  assert.equal(
    manifest.dependencies.next,
    '16.4.6',
    'a package the app already has keeps its version',
  );
  assert.equal(await read(plan.target, '.env.example'), 'NOTES_URL=https://notes.example\n');
  // The generator's own agent files are still there.
  await exists(plan.target, 'AGENTS.md');
});

test('a template that does not fit stops before anything is written', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'app');
  await assert.rejects(
    planProject(target, { template: path.join(root, 'nowhere') }),
    /needs a bitakit\.template\.json/,
  );
  const needsShell = await templateFolder(root, { name: 'Framed', features: ['shell'] });
  await assert.rejects(
    planProject(target, { template: needsShell, features: [] }),
    /needs the feature shell\. Set --framework and --features to fit it\./,
  );
  await assert.rejects(
    planProject(target, { template: needsShell, type: 'plugin' }),
    /cannot be combined with --plugin/,
  );
  const tanstackOnly = await templateFolder(root, { name: 'Other', frameworks: ['tanstack'] });
  await assert.rejects(
    planProject(target, { template: tanstackOnly }),
    /made for tanstack, not next/,
  );
  const unknownKey = await templateFolder(root, { name: 'Typo', dependecies: {} });
  await assert.rejects(planProject(target, { template: unknownKey }), /unknown key dependecies/);
  const ownsManifest = await templateFolder(root, { name: 'Greedy' }, { 'package.json': '{}' });
  await assert.rejects(planProject(target, { template: ownsManifest }), /contains package\.json/);
  await assert.rejects(access(target), 'nothing was created');
});

test('a template names paths that stay out of Git', async (t) => {
  const root = await workspace(t);
  const template = await templateFolder(root, { name: 'Local data', ignore: ['.data/', '.env*'] });
  const plan = await planProject(path.join(root, 'app'), { template, install: false });
  await createProject(plan, { run: scaffoldNext });
  const ignored = (await read(plan.target, '.gitignore')).split('\n');
  assert.equal(ignored.filter((line) => line === '.data/').length, 1);
  assert.equal(
    ignored.filter((line) => line === '.env*').length,
    1,
    'a line already there stays once',
  );
});

test('the preset "saas" is a template that comes with the generator', async (t) => {
  const root = await workspace(t);
  assert.deepEqual(await presetNames(), ['saas']);
  const plan = await planProject(path.join(root, 'app'), { preset: 'saas', install: false });
  assert.equal(plan.template.name, 'SaaS base');
  assert.equal(plan.template.preset, 'saas');
  assert.equal(plan.sample, false);
  await createProject(plan, { run: scaffoldNext });

  for (const file of [
    'bitakit.config.ts',
    'src/roles.ts',
    'src/server/auth.ts',
    'src/server/request-context.ts',
    'src/server/services/request-context.ts',
    'src/server/services/database.ts',
    'src/app/api/auth/[...all]/route.ts',
    'src/app/api/rpc/[...path]/route.ts',
    'src/components/providers.tsx',
    'src/components/workspace.tsx',
  ])
    await exists(plan.target, file);
  assert.match(
    await read(plan.target, 'src/app/(app)/layout.tsx'),
    /Workspace/,
    'the frame asks for sign-in first',
  );
  assert.doesNotMatch(
    await read(plan.target, 'src/components/providers.tsx'),
    /navigate\s*:|useRouter\(/,
    'keep native auth navigation so the protected page reads a fresh session after sign-in',
  );
  await missing(plan.target, 'bitakit.template.json');
  const manifest = JSON.parse(await read(plan.target, 'package.json'));
  // BitaKit's own packages follow the generator's release line, like the ones it adds itself.
  for (const name of ['data', 'server-settings', 'jobs', 'organizations'])
    assert.equal(manifest.dependencies[`@bitakit/${name}`], packageRange(name), name);
  for (const name of [
    '@bitakit/better-auth',
    '@bitakit/better-auth-ui',
    'better-auth',
    'better-sqlite3',
  ])
    assert.ok(manifest.dependencies[name], name);
  assert.match(await read(plan.target, '.env.example'), /^BETTER_AUTH_SECRET=$/m);
  assert.match(await read(plan.target, '.gitignore'), /^\.data\/$/m);
});

test('the closing lines name the tables before the first start', async (t) => {
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const run = (...args) =>
    execa(process.execPath, [cli, 'app', '--no-install', '--yes', ...args], { cwd: root });
  const dry = await run('--preset', 'saas', '--dry-run');
  assert.match(dry.stdout, /^Create the tables before the first start: npx bitakit-data migrate$/m);
  const saas = await run('--preset', 'saas');
  assert.match(saas.stdout, /cd app\nnpm install\nnpx bitakit-data migrate\nnpm run dev\n/);
  assert.equal(saas.stdout.match(/bitakit-data migrate/g).length, 1, 'named once');
  // An app without tables of its own has nothing to create.
  await rm(path.join(root, 'app'), { recursive: true });
  const plain = await run('--features', 'none');
  assert.match(plain.stdout, /cd app\nnpm install\nnpm run dev\n/);
});

test('a preset that does not fit stops before anything is written', async (t) => {
  const root = await workspace(t);
  const target = path.join(root, 'app');
  await assert.rejects(
    planProject(target, { preset: 'crm' }),
    /Unknown preset "crm"\. Choose saas\./,
  );
  await assert.rejects(
    planProject(target, { preset: 'saas', template: path.join(root, 'mine') }),
    /choose --preset or --template/,
  );
  await assert.rejects(
    planProject(target, { preset: 'saas', type: 'plugin' }),
    /cannot be combined with --plugin/,
  );
  await assert.rejects(
    planProject(target, { preset: 'saas', starter: 'acme/storefront' }),
    /cannot be combined with --preset/,
  );
  await assert.rejects(
    planProject(target, { preset: 'saas', framework: 'tanstack' }),
    /made for next, not tanstack/,
  );
  await assert.rejects(
    planProject(target, { preset: 'saas', features: [] }),
    /needs the feature shell/,
  );
  await assert.rejects(access(target), 'nothing was created');
});

const starterExample = `# The address of your KnightCMS site
KNIGHTCMS_URL=

# A read key from KnightCMS
# (Settings, API keys)
KNIGHTCMS_API_KEY=
NEXT_PUBLIC_SITE_NAME="My shop"
`;

/**
 * A marketplace that serves one starter, `acme/storefront` 1.2.0, packed from `files`, and one
 * plugin. `state.sha256` replaces the hash its listing names; `requests` records what was asked.
 */
async function starterMarketplace(t, files = {}, state = {}) {
  const source = await workspace(t);
  const defaults = {
    'package.json': JSON.stringify({
      name: 'storefront',
      version: '1.2.0',
      scripts: { dev: 'next dev' },
      dependencies: { next: '16.4.6', '@bitakit/core': '^0.3.0', '@bitakit/shell': '^0.3.0' },
    }),
    '.env.example': starterExample,
    '.gitignore': 'node_modules/\n.env*\n',
    'AGENTS.md':
      '# Storefront\n\n<!-- BEGIN:bitakit-agent-rules -->\nRules of an older release.\n<!-- END:bitakit-agent-rules -->\n',
    'src/app/page.tsx': 'export default function Page() {}\n',
    'package-lock.json': '{}',
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  };
  // `undefined` takes a default file out of the starter.
  const all = Object.fromEntries(
    Object.entries({ ...defaults, ...files }).filter(([, content]) => content !== undefined),
  );
  for (const [file, content] of Object.entries(all)) {
    await mkdir(path.dirname(path.join(source, file)), { recursive: true });
    await writeFile(path.join(source, file), content);
  }
  const archive = path.join(await workspace(t), 'storefront-1.2.0.tgz');
  await packStarter(
    source,
    Object.keys(all).map((file) => ({ path: file })),
    archive,
  );
  const bytes = await readFile(archive);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const requests = [];
  const item = (extra) => ({
    version: '1.2.0',
    latest: '1.2.0',
    publisher: 'acme',
    trust: state.trust ?? 'community',
    needs: { plugins: [], setup: ['Create a read key in KnightCMS.'] },
    ...extra,
  });
  const items = {
    'acme/storefront': item({
      id: 'acme/storefront',
      title: 'Storefront',
      kind: { id: 'bitakit.starter', label: 'Starter', installWay: 'create' },
      product: { id: 'knightcms', name: 'KnightCMS', range: '>=0.3 <1' },
      artifact: {
        type: 'file',
        path: 'storefront-1.2.0.tgz',
        format: 'bitakit.starter@1',
        sha256: state.sha256 ?? sha256,
      },
    }),
    'acme/price-field': item({
      id: 'acme/price-field',
      title: 'Price field',
      kind: { id: 'bitakit.plugin', label: 'Plugin', installWay: 'build' },
      product: { id: '*', name: 'Every BitaKit app', range: '*' },
      artifact: { type: 'npm', name: '@acme/price-field', version: '1.2.0', integrity: 'sha512-a' },
    }),
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://stub');
    requests.push(`${url.pathname}${url.search}`);
    const found = items[url.pathname.replace('/v1/items/', '')];
    if (state.previous && url.pathname === '/files/acme/storefront/1.1.0/storefront-1.1.0.tgz')
      return response.end(state.previous.bytes);
    if (url.pathname.startsWith('/v1/items/') && found) {
      response.writeHead(200, { 'content-type': 'application/json' });
      if (state.previous && url.searchParams.get('version') === '1.1.0')
        return response.end(
          JSON.stringify({
            ...found,
            version: '1.1.0',
            artifact: {
              ...found.artifact,
              path: 'storefront-1.1.0.tgz',
              sha256: state.previous.sha256,
            },
          }),
        );
      return response.end(JSON.stringify(found));
    }
    if (url.pathname === '/files/acme/storefront/1.2.0/storefront-1.2.0.tgz') {
      response.writeHead(200, { 'content-type': 'application/gzip' });
      return response.end(bytes);
    }
    response.writeHead(404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found.' } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { origin: `http://127.0.0.1:${server.address().port}`, requests, sha256, bytes };
}

test('compare-from previews upgrades without modifying or executing an existing starter', async (t) => {
  const previous = await starterMarketplace(t, {
    'obsolete.ts': 'old',
    'move.ts': 'before',
    'mine.ts': 'start',
    'applied.ts': 'start',
    'gone.ts': 'before',
  });
  const next = await starterMarketplace(
    t,
    {
      'new.ts': 'new',
      'move.ts': 'after',
      'mine.ts': 'changed',
      'applied.ts': 'changed',
      'gone.ts': 'after',
      'dir/link': 'other',
      '.env.example': starterExample + '\nEXTRA_TOKEN=example-secret\n',
    },
    { previous },
  );
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const run = (...args) =>
    execa(process.execPath, [cli, '.', ...args], {
      cwd: root,
      reject: false,
      env: { BITAKIT_MARKETPLACE_URL: next.origin },
    });
  for (const [name, value] of Object.entries({
    'package.json': '{}',
    'mine.ts': 'personal edit',
    'move.ts': 'before',
    'obsolete.ts': 'old',
    'applied.ts': 'changed',
    '.env.example': starterExample,
    '.env.local': 'PRIVATE=value',
    'keep.txt': 'safe',
  }))
    await writeFile(path.join(root, name), value);
  const outside = await workspace(t);
  await writeFile(path.join(outside, 'link'), 'other');
  await symlink(outside, path.join(root, 'dir'), 'junction');
  const args = ['--starter', 'acme/storefront@1.2.0', '--compare-from', '1.1.0'];
  const original = await readdir(root);
  const result = await run(...args, '--json');
  assert.equal(result.exitCode, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.addedVariables, ['EXTRA_TOKEN']);
  assert.deepEqual(
    report.files.map(({ path, change, status }) => [path, change, status]),
    [
      ['.env.example', 'update', 'pending'],
      ['applied.ts', 'update', 'applied'],
      ['dir/link', 'add', 'conflict'],
      ['gone.ts', 'update', 'conflict'],
      ['mine.ts', 'update', 'conflict'],
      ['move.ts', 'update', 'pending'],
      ['new.ts', 'add', 'pending'],
      ['obsolete.ts', 'remove', 'pending'],
    ],
  );
  assert.doesNotMatch(result.stdout, /personal edit|example-secret|PRIVATE|keep.txt/);
  assert.equal(report.from, '1.1.0');
  assert.equal(report.to, '1.2.0');
  assert.equal(report.official, false);
  const plain = await run('--starter', 'acme/storefront', '--compare-from', '1.1.0');
  assert.match(plain.stdout, /conflict +update +"mine.ts"/);
  assert.match(plain.stdout, /No project files were written/);
  assert.notEqual((await run('--compare-from', '1.0.0')).exitCode, 0);
  assert.notEqual(
    (await run('--starter', 'acme/storefront', '--compare-from', '9.0.0')).exitCode,
    0,
  );
  const bad = await starterMarketplace(t, {}, { previous, sha256: '0'.repeat(64) });
  assert.match((await run(...args, '--marketplace', bad.origin)).stderr, /SHA-256/);
  assert.deepEqual(await readdir(root), original);
  assert.equal(await read(root, 'mine.ts'), 'personal edit');
  assert.equal(await read(root, '.env.local'), 'PRIVATE=value');
  assert.equal(await read(root, 'obsolete.ts'), 'old');
});

test('a starter from the marketplace becomes the app: checked, unpacked, named and set up', async (t) => {
  const market = await starterMarketplace(t);
  const root = await workspace(t);
  const target = path.join(root, 'my-shop');

  const starter = await readStarterItem('acme/storefront', { marketplace: market.origin, env: {} });
  assert.deepEqual(starter, {
    marketplace: market.origin,
    id: 'acme/storefront',
    version: '1.2.0',
    title: 'Storefront',
    kind: 'Starter',
    way: 'create',
    publisher: 'acme',
    official: false,
    product: { id: 'knightcms', name: 'KnightCMS', range: '>=0.3 <1' },
    setup: ['Create a read key in KnightCMS.'],
    page: `${market.origin}/acme/storefront`,
    artifact: { path: 'storefront-1.2.0.tgz', sha256: market.sha256 },
  });
  // Reading the item downloads nothing.
  assert.deepEqual(market.requests, ['/v1/items/acme/storefront']);

  // The archive's own .env.example is the setup form.
  const download = await downloadStarter(starter);
  assert.deepEqual(download.questions, [
    {
      name: 'KNIGHTCMS_URL',
      question: 'The address of your KnightCMS site',
      example: '',
      secret: false,
    },
    {
      name: 'KNIGHTCMS_API_KEY',
      question: 'A read key from KnightCMS (Settings, API keys)',
      example: '',
      secret: true,
    },
    {
      name: 'NEXT_PUBLIC_SITE_NAME',
      question: 'NEXT_PUBLIC_SITE_NAME',
      example: 'My shop',
      secret: false,
    },
  ]);
  await missing(root, 'my-shop');

  const plan = await planProject(target, { starter, packageManager: 'pnpm' });
  const commands = [];
  const answers = { KNIGHTCMS_URL: 'https://acme.example', KNIGHTCMS_API_KEY: 'a key #1' };
  const { kept } = await createProject(
    { ...plan, starter: { ...starter, download, answers } },
    { run: async (command, args, cwd) => commands.push([command, args, cwd]) },
  );
  assert.deepEqual(kept, []);
  // Nothing runs but the install, with the package manager that started the generator.
  assert.deepEqual(commands, [['pnpm', ['install'], target]]);
  assert.equal(await read(target, 'src/app/page.tsx'), 'export default function Page() {}\n');
  // The package is named after its folder, not after the starter.
  assert.equal(JSON.parse(await read(target, 'package.json')).name, 'my-shop');
  // The answers are in .env.local; comments and unanswered variables stay as the example had them.
  assert.equal(
    await read(target, '.env.local'),
    starterExample
      .replace('KNIGHTCMS_URL=', 'KNIGHTCMS_URL=https://acme.example')
      .replace('KNIGHTCMS_API_KEY=', 'KNIGHTCMS_API_KEY="a key #1"'),
  );
  // It may hold keys: nobody else on the computer reads it. Windows has no such file modes.
  if (process.platform !== 'win32')
    assert.equal((await stat(path.join(target, '.env.local'))).mode & 0o777, 0o600);
  assert.equal(await read(target, '.env.example'), starterExample);
  // Only the lockfile of the package manager that installs stays.
  await exists(target, 'pnpm-lock.yaml');
  await missing(target, 'package-lock.json');
  // A BitaKit app gets this release's rules and skill, whatever the starter shipped.
  const agents = await read(target, 'AGENTS.md');
  assert.match(agents, /^# Storefront\n/);
  assert.doesNotMatch(agents, /Rules of an older release/);
  assert.match(agents, /One feature = one folder in `src\/plugins\/<name>\/`/);
  assert.equal(await read(target, 'CLAUDE.md'), '@AGENTS.md\n');
  await exists(target, '.agents/skills/bitakit-app-development/SKILL.md');
  await exists(target, '.claude/skills/bitakit-app-development/SKILL.md');

  await download.remove();
  await assert.rejects(access(download.archive));

  // A starter is the whole app: nothing of the generator's own is combined with it.
  await assert.rejects(
    planProject(path.join(root, 'other'), { starter, type: 'plugin' }),
    /cannot be combined with --plugin/,
  );
  await assert.rejects(
    planProject(path.join(root, 'other'), { starter, template: './template' }),
    /cannot be combined with --template/,
  );
});

test('an archive that does not match its hash, and an item that is no starter, create nothing', async (t) => {
  const market = await starterMarketplace(t, {}, { sha256: 'f'.repeat(64) });
  const options = { marketplace: market.origin, env: {} };
  const starter = await readStarterItem('acme/storefront@1.2.0', options);
  assert.deepEqual(market.requests, ['/v1/items/acme/storefront?version=1.2.0']);
  await assert.rejects(downloadStarter(starter), /does not match its SHA-256.*not unpacked/);

  await assert.rejects(
    readStarterItem('acme/price-field', options),
    /acme\/price-field is a Plugin, not a Starter: add it to an app with --with acme\/price-field instead of --starter\. Its page: http/,
  );
  await assert.rejects(readStarterItem('acme/unknown', options), /has no item "acme\/unknown"/);
  await assert.rejects(
    readStarterItem('acme/unknown@9.9.9', options),
    /has no item "acme\/unknown" at version 9\.9\.9/,
  );
  assert.deepEqual(parseItem('acme/storefront@2.0.0-beta.1'), {
    id: 'acme/storefront',
    version: '2.0.0-beta.1',
  });
  for (const spec of ['storefront', '@acme/storefront', 'acme/storefront@', 'Acme/Store'])
    assert.throws(() => parseItem(spec), /is not a marketplace item\. Use its item id/);
  // Only an https marketplace, or one on this computer.
  await assert.rejects(
    readStarterItem('acme/storefront', { marketplace: 'http://marketplace.example.com', env: {} }),
    /Use an https:\/\/ marketplace address/,
  );
});

test('.env.example is the setup form: comments are the questions, answers fill .env.local', () => {
  const example = '# Where it runs\nexport APP_URL=http://localhost:3000 # dev\n\nAUTH_SECRET=\n';
  assert.deepEqual(setupQuestions(example), [
    { name: 'APP_URL', question: 'Where it runs', example: 'http://localhost:3000', secret: false },
    { name: 'AUTH_SECRET', question: 'AUTH_SECRET', example: '', secret: true },
  ]);
  assert.equal(
    setupText(example, { APP_URL: 'https://shop.example', AUTH_SECRET: 'say "hi"' }),
    '# Where it runs\nAPP_URL=https://shop.example\n\nAUTH_SECRET="say \\"hi\\""\n',
  );
  // Without answers the example is the file.
  assert.equal(setupText(example), example);
  assert.equal(setupText(example, { AUTH_SECRET: '' }), example);
});

test('CLI --starter shows what it is, asks nothing with --yes and refuses a community one without', async (t) => {
  const market = await starterMarketplace(t, { 'pnpm-lock.yaml': undefined });
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const run = (...args) =>
    execa(process.execPath, [cli, ...args], {
      cwd: root,
      reject: false,
      env: { BITAKIT_MARKETPLACE_URL: market.origin },
    });

  const dry = await run('shop', '--starter', 'acme/storefront', '--dry-run');
  assert.equal(dry.exitCode, 0, dry.stderr);
  assert.match(dry.stdout, /Starter: +Storefront 1\.2\.0 \(acme\/storefront\)/);
  assert.match(dry.stdout, /Publisher: +acme · Community/);
  assert.match(dry.stdout, /Works with: KnightCMS >=0\.3 <1/);
  await missing(root, 'shop');
  // A dry run reads the item and downloads nothing.
  assert.ok(!market.requests.some((request) => request.startsWith('/files/')));

  // Installing runs the app's packages: a person agrees to that for a community publisher.
  const refused = await run('shop', '--starter', 'acme/storefront', '--no-install');
  assert.equal(refused.exitCode, 1);
  assert.match(refused.stderr, /acme is a community publisher.*run again with --yes/s);
  await missing(root, 'shop');

  const created = await run('shop', '--starter', 'acme/storefront', '--no-install', '--yes');
  assert.equal(created.exitCode, 0, created.stderr);
  assert.match(created.stdout, /Done! Created Storefront 1\.2\.0\./);
  assert.match(
    created.stdout,
    /cd shop\nnpm install\n\nFill in \.env\.local first: KNIGHTCMS_URL, KNIGHTCMS_API_KEY\.\nnpm run dev/,
  );
  assert.match(created.stdout, /Before it works:\n- Create a read key in KnightCMS\./);
  assert.equal(JSON.parse(await read(root, 'shop/package.json')).name, 'shop');
  assert.equal(await read(root, 'shop/.env.local'), starterExample);

  const combined = await run('other', '--starter', 'acme/storefront', '--framework', 'next');
  assert.equal(combined.exitCode, 1);
  assert.match(combined.stderr, /cannot be combined with --framework/);
});

/**
 * A marketplace that serves items of every install way: two app layouts (a community one and an
 * official one that also fills the sign-in frame), a feature with setup steps, a generator
 * feature, a Starter, an Instant item and one with a way no release knows.
 */
async function itemMarketplace(t) {
  const requests = [];
  const plugin = { id: 'bitakit.plugin', label: 'Plugin', installWay: 'build' };
  const everyApp = { id: '*', name: 'Every BitaKit app', range: '*' };
  const npm = (name, version) => ({ type: 'npm', name, version, integrity: 'sha512-abc=' });
  const item = (id, extra) => ({
    id,
    version: extra.artifact?.version ?? '1.0.0',
    latest: extra.artifact?.version ?? '1.0.0',
    publisher: id.split('/')[0],
    trust: id.startsWith('bitakit/') ? 'official' : 'community',
    kind: plugin,
    product: everyApp,
    contains: [],
    needs: { plugins: [], setup: [] },
    ...extra,
  });
  const items = Object.fromEntries(
    [
      item('acme/rail', {
        title: 'Rail',
        artifact: npm('@acme/bitakit-rail', '1.2.0'),
        skills: [{ name: 'acme-rail', description: 'Compose a navigation rail.' }],
        contains: [{ id: 'layout.app', label: 'App frames', count: 1 }],
        needs: { plugins: [{ id: 'shell' }], setup: [] },
      }),
      item('bitakit/dock', {
        title: 'Dock',
        artifact: npm('@bitakit/dock', '2.0.0'),
        contains: [
          { id: 'layout.app', label: 'App frames', count: 1 },
          { id: 'layout.auth', label: 'Sign-in frames', count: 1 },
        ],
        needs: { plugins: [{ id: 'shell' }], setup: [] },
      }),
      item('bitakit/notes', {
        title: 'Notes',
        artifact: npm('@bitakit/notes', '0.4.0'),
        product: { id: 'knightcms', name: 'KnightCMS', range: '>=0.3 <1' },
        permissions: { adds: { notes: ['read', 'write'] }, checks: {} },
        needs: { plugins: [{ id: 'mailer' }], setup: ['Create a mail sender.'] },
      }),
      item('bitakit/quick-search', {
        title: 'Quick Search',
        artifact: npm('@bitakit/quick-search', '0.3.3'),
      }),
      item('acme/storefront', {
        title: 'Storefront',
        kind: { id: 'bitakit.starter', label: 'Starter', installWay: 'create' },
        artifact: {
          type: 'file',
          path: 'storefront-1.0.0.tgz',
          format: 'bitakit.starter@1',
          sha256: 'a'.repeat(64),
        },
      }),
      item('knight/returns', {
        title: 'Returns',
        kind: { id: 'knightcms.template', label: 'Template', installWay: 'in-app' },
        product: { id: 'knightcms', name: 'KnightCMS', range: '>=0.1.0' },
        artifact: {
          type: 'file',
          path: 'returns.knightcms-template.json',
          format: 'knightcms.template@1',
          sha256: 'b'.repeat(64),
        },
      }),
      item('acme/odd', {
        title: 'Odd',
        kind: { id: 'acme.odd', label: 'Odd', installWay: 'teleport' },
        artifact: npm('@acme/odd', '1.0.0'),
      }),
    ].map((entry) => [entry.id, entry]),
  );
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://stub');
    requests.push(`${url.pathname}${url.search}`);
    const found = items[url.pathname.replace('/v1/items/', '')];
    response.writeHead(found ? 200 : 404, { 'content-type': 'application/json' });
    response.end(JSON.stringify(found ?? { error: { code: 'NOT_FOUND', message: 'Not found.' } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { origin: `http://127.0.0.1:${server.address().port}`, requests };
}

/** What installing the items' packages leaves in `node_modules`: their build records. */
async function installItemPackages(root) {
  const packages = {
    '@acme/bitakit-rail': {
      version: '1.2.0',
      id: 'rail',
      contributions: [{ slot: 'layout.app', key: 'default', file: 'ui/layouts/app.tsx' }],
    },
    '@bitakit/dock': {
      version: '2.0.0',
      id: 'dock',
      contributions: [
        { slot: 'layout.app', key: 'default', file: 'ui/layouts/app.tsx' },
        { slot: 'layout.auth', key: 'split', file: 'ui/layouts/auth/split.tsx' },
      ],
    },
    // A feature: operations, a permission, and a file for the app that uses another package.
    '@bitakit/notes': {
      version: '0.4.0',
      id: 'notes',
      contributions: [],
      files: {
        'dist/server.json': { version: 1, operations: [{ id: 'notes.list', exposed: true }] },
        'dist/plugin.permissions.json': {
          version: 1,
          pluginId: 'notes',
          declares: { notes: ['read', 'write'] },
          operations: [],
          unresolved: [],
        },
        'template/bitakit.template.json': {
          name: 'Notes',
          dependencies: { '@acme/box': '^1.0.0' },
          env: { NOTES_KEY: '' },
        },
        'template/src/actions/notes.ts': {},
      },
    },
    '@bitakit/quick-search': { version: '0.3.3', id: 'quick-search', contributions: [] },
  };
  for (const [name, { version, id, contributions, files = {} }] of Object.entries(packages)) {
    const directory = path.join(root, 'node_modules', name);
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, 'package.json'),
      JSON.stringify({ name, version, bitakit: { plugin: './plugin', id } }),
    );
    await writeFile(path.join(directory, 'plugin.js'), `export default () => ({ id: "${id}" });\n`);
    await writeFile(
      path.join(directory, 'plugin.slots.json'),
      JSON.stringify({ version: 1, pluginId: id, definitions: [], unresolved: [], contributions }),
    );
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
      await writeFile(path.join(directory, file), JSON.stringify(content));
    }
  }
  // Once an item is chosen, the app's bitakit.config.ts imports @bitakit/discovery, as installed.
  await symlink(
    fileURLToPath(new URL('../../discovery', import.meta.url)),
    path.join(root, 'node_modules/@bitakit/discovery'),
  );
  // The rail ships an agent skill beside its entry, as `bitakit build` leaves it.
  const skill = path.join(root, 'node_modules/@acme/bitakit-rail/skills/acme-rail');
  await mkdir(skill, { recursive: true });
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: acme-rail\ndescription: Use when arranging the rail layout.\n---\n\n# Rail\n',
  );
}

test('--with names items once with commas or repeated; every item is read and checked first', async (t) => {
  assert.deepEqual(parseItems(['acme/rail, bitakit/notes@0.4.0', 'acme/rail', 'bitakit/dock']), [
    { id: 'acme/rail', version: undefined },
    { id: 'bitakit/notes', version: '0.4.0' },
    { id: 'bitakit/dock', version: undefined },
  ]);
  assert.throws(
    () => parseItems(['acme/rail,acme/rail@1.0.0']),
    /acme\/rail is named twice with different versions \(the newest and 1\.0\.0\)/,
  );
  assert.throws(() => parseItems(['Rail']), /"Rail" is not a marketplace item\. Use its item id/);
  assert.throws(() => parseItems([' , ']), /--with takes item ids/);

  const market = await itemMarketplace(t);
  const options = { marketplace: market.origin, env: {} };
  const [rail, notes] = await readItems(['acme/rail@1.2.0,bitakit/notes'], options);
  assert.deepEqual(market.requests, [
    '/v1/items/acme/rail?version=1.2.0',
    '/v1/items/bitakit/notes',
  ]);
  assert.deepEqual(rail, {
    marketplace: market.origin,
    id: 'acme/rail',
    version: '1.2.0',
    title: 'Rail',
    kind: 'Plugin',
    way: 'build',
    publisher: 'acme',
    official: false,
    product: undefined,
    page: `${market.origin}/acme/rail`,
    package: { name: '@acme/bitakit-rail', version: '1.2.0' },
    parts: ['layout.app'],
    choose: 'npx bitakit shell use @acme/bitakit-rail',
    setsUp: false,
    permissions: {},
    needs: ['shell'],
    setup: [],
    skills: ['acme-rail'],
  });
  assert.equal(notes.official, true);
  assert.equal(notes.choose, undefined);
  assert.deepEqual(notes.setup, ['Create a mail sender.']);
  assert.equal(notes.setsUp, true);
  assert.deepEqual(notes.permissions, { notes: ['read', 'write'] });
  // A set for several parts is chosen in all of them.
  const [dock] = await readItems('bitakit/dock', options);
  assert.equal(dock.choose, 'npx bitakit shell use @bitakit/dock --all');
  assert.deepEqual(dock.parts, ['layout.app', 'layout.auth']);

  // One sentence each, with the item and its page; a good item beside it changes nothing.
  await assert.rejects(
    readItems('acme/rail,acme/unknown', options),
    /has no item "acme\/unknown"\./,
  );
  await assert.rejects(
    readItems('acme/storefront', options),
    /acme\/storefront is a Starter, a complete app: create the app from it with --starter acme\/storefront instead of --with\. Its page: http\S+\/acme\/storefront$/,
  );
  await assert.rejects(
    readItems('knight/returns', options),
    /knight\/returns is an Instant item: it installs from the Marketplace page of your KnightCMS app while that app runs.* Its page: http\S+\/knight\/returns$/,
  );
  await assert.rejects(
    readItems('acme/odd', options),
    /acme\/odd installs in a way this generator does not know \("teleport"\)\. Its page says how to install it: http\S+\/acme\/odd$/,
  );
});

test('items add their packages, bring the features they need, are set up and chosen for the parts they fill', async (t) => {
  const market = await itemMarketplace(t);
  const root = await workspace(t);
  const target = path.join(root, 'app');
  const items = await readItems(['acme/rail,bitakit/notes', 'bitakit/dock,bitakit/quick-search'], {
    marketplace: market.origin,
    env: {},
  });

  // A layout needs the Shell and an item may be a generator feature: both join the plan.
  const plan = await planProject(target, { features: [], items, packageManager: 'pnpm' });
  assert.deepEqual(plan.features, ['preferences', 'shell', 'quick-search']);
  assert.deepEqual(missingNeeds(items, { features: plan.features }), [
    { item: items[1], plugin: 'mailer' },
  ]);
  assert.deepEqual(itemSummary(items, { missing: [{ item: items[1], plugin: 'mailer' }] }), [
    'With:      Rail 1.2.0 (acme/rail)',
    `           acme · Community · ${market.origin}/acme/rail`,
    '           adds @acme/bitakit-rail@1.2.0; needs shell; agent skills: acme-rail; selected for layout.app',
    'With:      Notes 0.4.0 (bitakit/notes)',
    `           bitakit · Official · ${market.origin}/bitakit/notes`,
    '           adds @bitakit/notes@0.4.0; works with KnightCMS >=0.3 <1; needs mailer (not in this app)',
    '           the browser may call its operations; choose in src/roles.ts who may use notes; a needed plugin that npm brings along is set up the same way',
    'With:      Dock 2.0.0 (bitakit/dock)',
    `           bitakit · Official · ${market.origin}/bitakit/dock`,
    '           adds @bitakit/dock@2.0.0; needs shell; selected for layout.auth; layout.app stays with Rail',
    'With:      Quick Search 0.3.3 (bitakit/quick-search)',
    `           bitakit · Official · ${market.origin}/bitakit/quick-search`,
    '           adds @bitakit/quick-search@0.3.3',
    '           the browser may call its operations, if it has any; it adds no permission, so its own code decides who may use it',
  ]);
  // In an app with roles, the rights as the setup grants them: what has both `read` and `manage`
  // stays the owner's.
  const paid = { ...items[1], permissions: { notes: ['write'], plan: ['manage', 'read'] } };
  assert.equal(
    itemSummary([paid], { roles: true }).at(-1),
    '           the browser may call its operations; owner and admin may use notes; only the owner manages plan, the admin reads it',
  );
  // A layout is only chosen: nothing of it is opened.
  assert.doesNotMatch(itemSummary([items[0]]).join('\n'), /the browser may call/);
  await assert.rejects(
    planProject(target, { type: 'plugin', items }),
    /--with adds marketplace items to an app; it cannot be combined with --plugin\./,
  );
  await assert.rejects(
    planProject(target, { starter: { id: 'acme/storefront' }, items }),
    /A starter is a complete app; it cannot be combined with --with\./,
  );
  await missing(root, 'app');

  const installs = [];
  const { selection, setup, skills } = await createProject(plan, {
    run: async (command, args, cwd) => {
      if (args[0] !== 'install') return scaffoldNext(command, args);
      const { dependencies } = JSON.parse(await read(cwd, 'package.json'));
      installs.push([command, ...args, dependencies['@acme/box']]);
      assert.equal(dependencies['@acme/bitakit-rail'], '1.2.0');
      if (installs.length === 1) await installItemPackages(cwd);
    },
  });
  // One install for all items, and one more for the package that the notes' own file uses: it
  // changes the lockfile, which pnpm allows in CI only when told so.
  assert.deepEqual(installs, [
    ['pnpm', 'install', undefined],
    ['pnpm', 'install', '--no-frozen-lockfile', '^1.0.0'],
  ]);
  const { dependencies } = JSON.parse(await read(target, 'package.json'));
  // Each package at the version its listing names; a feature's package keeps the generator's range.
  assert.equal(dependencies['@acme/bitakit-rail'], '1.2.0');
  assert.equal(dependencies['@bitakit/notes'], '0.4.0');
  assert.equal(dependencies['@bitakit/dock'], '2.0.0');
  assert.equal(dependencies['@bitakit/quick-search'], packageRange('quick-search'));
  assert.equal(dependencies['@bitakit/shell'], packageRange('shell'));
  await exists(target, 'src/configs/shell.ts');

  // The first item named for a part gets it; the other is installed and stays a candidate.
  assert.deepEqual(
    selection.chosen.map(({ item, part, candidate }) => [item.id, part, candidate]),
    [
      ['acme/rail', 'layout.app', 'rail:default'],
      ['bitakit/dock', 'layout.auth', 'dock:split'],
    ],
  );
  assert.deepEqual(
    selection.open.map(({ item, part, by, command }) => [item.id, part, by.id, command]),
    [['bitakit/dock', 'layout.app', 'acme/rail', 'npx bitakit shell use @bitakit/dock']],
  );
  const config = await read(target, 'bitakit.config.ts');
  assert.match(config, /'layout\.app': 'rail:default'/);
  assert.match(config, /'layout\.auth': 'dock:split'/);

  // What the notes need from the app is written; this app has no roles to grant their rights to.
  assert.match(config, /server: \{ publish: \['notes\.\*'\] \}/);
  assert.equal(await read(target, 'src/actions/notes.ts'), '{}');
  assert.deepEqual(setup.open, [
    'Choose the permissions each role needs in src/roles.ts: notes (read, write)',
  ]);

  // The agent skill an item's package ships is copied for coding agents after the install.
  assert.deepEqual(
    skills.skills.map(({ file, change, source }) => [path.relative(target, file), change, source]),
    [
      ['.agents/skills/acme-rail/SKILL.md', 'installed', '@acme/bitakit-rail'],
      ['.claude/skills/acme-rail/SKILL.md', 'installed', '@acme/bitakit-rail'],
    ],
  );
  assert.match(await read(target, '.claude/skills/acme-rail/SKILL.md'), /# Rail/);
  assert.deepEqual(skillLines(skills), [
    'Agent skills from the packages (in .agents/skills/ and .claude/skills/):',
    '- acme-rail (@acme/bitakit-rail)',
  ]);
  assert.deepEqual(
    skillLines({
      skills: [],
      problems: [
        { file: 'a/.agents/skills/x/SKILL.md', reason: 'the skill "x" comes from @a/x and @b/x.' },
        { file: 'a/.claude/skills/x/SKILL.md', reason: 'the skill "x" comes from @a/x and @b/x.' },
      ],
    }),
    ['Agent skills not copied:', '- the skill "x" comes from @a/x and @b/x.'],
  );
  assert.deepEqual(skillLines(undefined), []);

  assert.deepEqual(
    itemNextSteps(items, { selection, setup, missing: [{ item: items[1], plugin: 'mailer' }] }),
    [
      'From the marketplace:',
      '- Rail 1.2.0 (acme/rail): layout.app uses rail:default',
      '- Notes 0.4.0 (bitakit/notes)',
      '- Dock 2.0.0 (bitakit/dock): layout.auth uses dock:split; layout.app stays with Rail; switch with npx bitakit shell use @bitakit/dock',
      '- Quick Search 0.3.3 (bitakit/quick-search)',
      '',
      'Already set up:',
      '- bitakit.config.ts: the browser may call the operations of notes',
      '- package.json: @acme/box',
      '- .env.example: NOTES_KEY, needed by a live server',
      '- New files: src/actions/notes.ts',
      '',
      'Before it works:',
      `- Notes needs the plugin "mailer" in the app; its page says where it comes from: ${market.origin}/bitakit/notes`,
      '- Notes: Create a mail sender.',
      '- Choose the permissions each role needs in src/roles.ts: notes (read, write)',
    ],
  );
  // Without an install nothing is chosen or copied yet: the commands are for afterwards.
  assert.deepEqual(itemNextSteps(items.slice(0, 3)).slice(0, 5), [
    'From the marketplace:',
    '- Rail 1.2.0 (acme/rail): after installing, choose it with npx bitakit shell use @acme/bitakit-rail',
    '- Notes 0.4.0 (bitakit/notes)',
    '- Dock 2.0.0 (bitakit/dock): after installing, choose it with npx bitakit shell use @bitakit/dock --all',
    'After installing, copy the agent skills the packages ship with npx bitakit init --update-agent-files.',
  ]);
});

test('what is left to a person: a package the app has is no step, and a failed setup names its command', async (t) => {
  const item = (name, ...setup) => ({
    title: name,
    package: { name: `@bitakit/${name}` },
    setsUp: true,
    setup,
  });
  const billing = item('billing', 'Add a payment provider plugin, for example `@bitakit/pay`.');
  const credits = item('credits', 'Optional: add `@bitakit/billing` to sell packs.', 'Set `KEY`.');
  const lines = (...options) => itemSetup(...options).slice(2);
  assert.deepEqual(lines([billing]), [`- billing: ${billing.setup[0]}`]);
  assert.deepEqual(lines([billing, item('pay')]), []);
  assert.deepEqual(lines([billing], { packages: ['@bitakit/pay'] }), []);
  assert.deepEqual(lines([billing, credits]), [
    `- billing: ${billing.setup[0]}`,
    '- credits: Set `KEY`.',
  ]);

  // Nothing is installed here, so nothing is written; the app's own files stay as they are.
  const root = await workspace(t);
  await writeFile(path.join(root, 'package.json'), '{}');
  const failed = await setUpItems(root, [billing, credits], { install: assert.fail });
  assert.deepEqual(failed.written, []);
  assert.match(
    failed.open.join('\n'),
    /^"@bitakit\/billing" is no installed plugin package of this app\..* Then run npx bitakit setup @bitakit\/billing @bitakit\/credits$/,
  );
  assert.deepEqual(await readdir(root), ['package.json']);
});

test('an item package the app has keeps its range, and one with a local tarball stays local', async (t) => {
  const root = await workspace(t);
  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({
      dependencies: { '@bitakit/quick-search': '^0.3.0' },
      devDependencies: { '@acme/tool': '^1.0.0' },
      overrides: { '@bitakit/notes': 'file:/packs/bitakit-notes-0.4.1.tgz' },
    }),
  );
  const item = (name, version) => ({ package: { name, version } });
  await addItemPackages(root, [
    item('@bitakit/quick-search', '0.3.3'),
    item('@acme/tool', '1.0.0'),
    item('@bitakit/notes', '0.4.0'),
    item('@acme/bitakit-rail', '1.2.0'),
  ]);
  assert.deepEqual(JSON.parse(await read(root, 'package.json')).dependencies, {
    '@bitakit/quick-search': '^0.3.0',
    '@bitakit/notes': 'file:/packs/bitakit-notes-0.4.1.tgz',
    '@acme/bitakit-rail': '1.2.0',
  });
});

// Runs the real create-next-app, which copies its template without network access when it
// does not install.
test('CLI --with shows the plan, asks for --yes before community code and names what is left', async (t) => {
  const market = await itemMarketplace(t);
  const root = await workspace(t);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const run = (...args) =>
    execa(process.execPath, [cli, ...args], {
      cwd: root,
      reject: false,
      env: { BITAKIT_MARKETPLACE_URL: market.origin },
    });

  const dry = await run('app', '--with', 'acme/rail', '--with', 'bitakit/notes', '--dry-run');
  assert.equal(dry.exitCode, 0, dry.stderr);
  assert.match(dry.stdout, /With: +Rail 1\.2\.0 \(acme\/rail\)\n +acme · Community · http/);
  assert.match(
    dry.stdout,
    /adds @acme\/bitakit-rail@1\.2\.0; needs shell; agent skills: acme-rail; selected for layout\.app/,
  );
  assert.match(dry.stdout, /With: +Notes 0\.4\.0 \(bitakit\/notes\)/);
  assert.match(dry.stdout, /Before it works:\n- Notes needs the plugin "mailer" in the app/);
  assert.match(dry.stdout, /- Notes: Create a mail sender\./);
  // What the setup opens, before anything is created; this app has no roles to grant rights to.
  assert.match(
    dry.stdout,
    /needs mailer \(not in this app\)\n +the browser may call its operations; choose in src\/roles\.ts who may use notes;/,
  );
  assert.doesNotMatch(dry.stdout, /owner and admin/);
  await missing(root, 'app');

  const saas = await run('app', '--preset', 'saas', '--with', 'bitakit/notes', '--dry-run');
  assert.equal(saas.exitCode, 0, saas.stderr);
  assert.match(
    saas.stdout,
    /Includes: +@bitakit\/better-auth, @bitakit\/better-auth-ui, @bitakit\/organizations/,
  );
  assert.match(saas.stdout, /npx bitakit-data migrate/);
  assert.match(saas.stdout, /- Notes: Create a mail sender\./);
  // The preset has roles, so the rights are granted.
  assert.match(
    saas.stdout,
    /\n +the browser may call its operations; owner and admin may use notes;/,
  );
  await missing(root, 'app');

  // Every item is checked before anything is written.
  const wrong = await run('app', '--with', 'acme/rail,knight/returns', '--yes', '--no-install');
  assert.equal(wrong.exitCode, 1);
  assert.match(wrong.stderr, /knight\/returns is an Instant item/);
  await missing(root, 'app');

  const refused = await run('app', '--with', 'acme/rail,bitakit/notes', '--no-install');
  assert.equal(refused.exitCode, 1);
  assert.match(
    refused.stderr,
    /acme is a community publisher\. Creating this app runs the code of acme\/rail and its packages' install scripts on your computer\. Look at http\S+\/acme\/rail, then run again with --yes\.\nNothing was created\./,
  );
  assert.match(
    refused.stdout,
    /\n +the browser may call its operations; choose in src\/roles\.ts who may use notes;/,
    'the plan with what the setup opens comes before the question',
  );
  await missing(root, 'app');

  // Official items need no agreement.
  const official = await run('official', '--with', 'bitakit/notes', '--dry-run');
  assert.equal(official.exitCode, 0, official.stderr);

  const created = await run(
    'app',
    '--with',
    'acme/rail,bitakit/notes',
    '--features',
    'none',
    '--no-install',
    '--yes',
  );
  assert.equal(created.exitCode, 0, created.stderr);
  assert.match(created.stdout, /Features: +preferences, shell\n/);
  assert.match(
    created.stdout,
    /From the marketplace:\n- Rail 1\.2\.0 \(acme\/rail\): after installing, choose it with npx bitakit shell use @acme\/bitakit-rail\n- Notes 0\.4\.0 \(bitakit\/notes\)\n/,
  );
  assert.match(created.stdout, /Before it works:\n- Notes needs the plugin "mailer" in the app/);
  assert.match(created.stdout, /- Notes: Create a mail sender\./);
  // Without an install the setup is a command of its own, after it; the rail needs none.
  assert.match(created.stdout, /npm install\s+npx bitakit setup @bitakit\/notes\s+npm run dev/);
  const { dependencies } = JSON.parse(await read(root, 'app/package.json'));
  assert.equal(dependencies['@acme/bitakit-rail'], '1.2.0');
  assert.equal(dependencies['@bitakit/notes'], '0.4.0');
  assert.ok(dependencies['@bitakit/shell']);

  for (const [flag, message] of [
    [
      ['--plugin'],
      /--with adds marketplace items to an app; it cannot be combined with --plugin\./,
    ],
    [
      ['--starter', 'acme/storefront'],
      /A starter is a complete app; it cannot be combined with --with\./,
    ],
  ]) {
    const combined = await run('other', '--with', 'bitakit/notes', ...flag, '--yes');
    assert.equal(combined.exitCode, 1);
    assert.match(combined.stderr, message);
  }
  await missing(root, 'other');
});
