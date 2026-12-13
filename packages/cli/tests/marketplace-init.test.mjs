import test from 'node:test';
import assert from 'node:assert/strict';
import {
  access,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  symlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import {
  generatedBlocks,
  publishingSkillName,
  shotsFileSchema,
  themeSteps,
  wordLimits,
} from '@bitakit/marketplace-format';
import { pluginFiles } from '../src/index.mjs';
import { themeFile } from '../src/templates.mjs';
import {
  cliVersion,
  publishingSkillSource,
  readSkillFiles,
  readSkillStamp,
  skillChecksum,
  stampSkill,
} from '../src/agent-skill.mjs';
import { formatInit, initMarketplacePage, pageScripts } from '../src/marketplace-init.mjs';
import {
  addJsonMembers,
  marketplaceMcpEntry,
  marketplaceMcpServer,
  mcpConfigFile,
  writeMcpConfig,
} from '../src/mcp-config.mjs';
import { defaultMarketplaceUrl } from '../src/marketplace-client.mjs';
import { bitakit, nextApp, project, write } from './helpers.mjs';

const read = (root, file) => readFile(path.join(root, file), 'utf8');
const json = async (root, file) => JSON.parse(await read(root, file));
const missing = (root, file) => assert.rejects(access(path.join(root, file)));
const under = (directory, files) =>
  Object.fromEntries(
    Object.entries(files).map(([file, content]) => [`${directory}/${file}`, content]),
  );

// The package manifest as a formatter leaves it: an array on one line, which a plain
// JSON.stringify would spread over three. The scripts are added without touching it.
const manifestText = `{
  "name": "@acme/bitakit-notes",
  "version": "0.1.0",
  "description": "Keep short notes beside your work and find them again.",
  "type": "module",
  "files": ["dist", "README.md"],
  "bitakit": { "plugin": "./plugin", "id": "notes" },
  "scripts": {
    "build": "bitakit build",
    "test": "node --test tests/*.test.ts"
  },
  "license": "MIT"
}
`;
const settings = `import { defineSettings, setting } from '@bitakit/core';
export default defineSettings({ pageSize: setting({ default: 20 }) });
`;
/** A plugin package: the complete example feature (a page, four Actions, a service, events). */
const pluginPackage = (extra = {}) => ({
  'package.json': manifestText,
  ...under('src', pluginFiles('notes')),
  ...extra,
});
const skillFiles = [
  '.agents/skills/bitakit-app-development/SKILL.md',
  '.claude/skills/bitakit-app-development/SKILL.md',
  `.agents/skills/${publishingSkillName}/SKILL.md`,
  `.claude/skills/${publishingSkillName}/SKILL.md`,
];
const pageFiles = [
  'marketplace/listing.json',
  'marketplace/README.md',
  'marketplace/shots.json',
  'marketplace/screenshots/.gitkeep',
];
/** Every file of a folder with its content, to prove a run changed nothing. */
async function snapshot(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = {};
  for (const entry of entries.filter((item) => item.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    files[path.relative(root, file)] = await readFile(file, 'utf8');
  }
  return files;
}

test('a plugin package gets the page skeleton, both skills, the MCP server and the scripts', async (t) => {
  const root = await project(pluginPackage({ 'src/settings.ts': settings }), t);
  const lines = [];
  const result = await initMarketplacePage({ cwd: root, log: (line) => lines.push(line) });
  assert.deepEqual(result, {
    version: 1,
    ok: true,
    sort: 'feature',
    created: [...pageFiles, ...skillFiles, mcpConfigFile],
    updated: ['package.json'],
    kept: [],
    next: [
      'npx bitakit marketplace shots',
      'npx bitakit marketplace check',
      'npx bitakit publish --dry-run',
    ],
    problems: [],
  });
  assert.deepEqual(lines, [
    ...result.created.map((file) => `created ${file}`),
    'updated package.json',
  ]);

  // The listing holds only what a person sets: the title and the summary to rewrite.
  assert.equal(
    await read(root, 'marketplace/listing.json'),
    '{\n  "title": "Notes",\n  "summary": "Keep short notes beside your work and find them again."\n}\n',
  );
  // The scene list: the main page with its sort's standard shots, the settings page on a laptop.
  const shots = await json(root, 'marketplace/shots.json');
  assert.deepEqual(shots, {
    scenes: [
      { name: 'overview', path: '/notes' },
      { name: 'settings', path: '/settings/notes', shots: ['laptop'] },
    ],
  });
  assert.equal(shotsFileSchema.safeParse(shots).success, true);
  assert.equal(await read(root, 'marketplace/screenshots/.gitkeep'), '');

  // The page text is the outline, with the first standard picture and the tables filled.
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /^# Notes\n/);
  assert.match(text, new RegExp(`${wordLimits.text.min} to ${wordLimits.text.max} characters`));
  assert.match(text, /!\[What the picture shows\]\(screenshots\/01-overview-laptop\.png\)/);
  assert.deepEqual(
    [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]),
    ['What you get', 'How to use it', 'Configuration', 'Extend it', 'Good to know', 'Support'],
  );
  const block = (name) =>
    text.slice(
      text.indexOf(generatedBlocks[name].begin) + generatedBlocks[name].begin.length,
      text.indexOf(generatedBlocks[name].end),
    );
  assert.match(block('provides'), /\| Pages \| `\/notes`, `\/settings\/notes` \|/);
  assert.match(block('provides'), /\| Actions \| `notes\.add` \(Add entry\), `notes\.clear`/);
  assert.match(block('provides'), /\| Settings \| `notes\.pageSize` \|/);
  assert.match(block('provides'), /\| Services \| `notes\.list` \|/);
  assert.match(block('provides'), /\| Events \| `notes\.changed` \|/);
  assert.match(block('configuration'), /\| `notes\.pageSize` \| `20` \| user \|/);

  // Both skills, stamped, in both agent folders.
  for (const file of skillFiles)
    assert.equal(readSkillStamp(await read(root, file)).version, cliVersion, file);
  assert.deepEqual(
    await readSkillFiles(path.join(root, `.claude/skills/${publishingSkillName}`)),
    publishingSkillSource(),
  );
  // The marketplace's MCP server, with no key in the file.
  assert.deepEqual(await json(root, mcpConfigFile), {
    mcpServers: {
      'bitakit-marketplace': {
        type: 'http',
        url: `${defaultMarketplaceUrl}/mcp`,
        headers: { Authorization: 'Bearer ${BITAKIT_MARKETPLACE_TOKEN:-}' },
      },
    },
  });
  // Two scripts joined the others; every other byte of package.json stayed.
  assert.equal(
    await read(root, 'package.json'),
    manifestText.replace(
      '    "test": "node --test tests/*.test.ts"\n',
      '    "test": "node --test tests/*.test.ts",\n    "shots": "bitakit marketplace shots",\n    "page:check": "bitakit marketplace check"\n',
    ),
  );
});

test('a second run keeps every file as it is', async (t) => {
  const root = await project(pluginPackage({ 'src/settings.ts': settings }), t);
  const first = await initMarketplacePage({ cwd: root });
  const before = await snapshot(root);
  const second = await initMarketplacePage({ cwd: root, update: true });
  assert.deepEqual(second.created, []);
  assert.deepEqual(second.updated, []);
  assert.deepEqual(second.kept, [...first.created, 'package.json']);
  assert.equal(second.ok, true);
  assert.deepEqual(second.next, first.next);
  assert.deepEqual(await snapshot(root), before);
});

test('an existing page text keeps its words; only the generated tables follow the source', async (t) => {
  const root = await project(pluginPackage(), t);
  await initMarketplacePage({ cwd: root });
  const written = (await read(root, 'marketplace/README.md')).replace(
    /<!-- What it does[^\n]*-->/,
    'Notes keeps short notes beside your work.',
  );
  assert.match(written, /Notes keeps short notes beside your work\./);
  assert.doesNotMatch(written, /## Configuration/);
  // A person wrote the text and marked where the settings table goes; the package grew.
  const mine = `${written}\n## Configuration\n\n${generatedBlocks.configuration.begin}\nold table\n${generatedBlocks.configuration.end}\n\nThe page size is counted in notes.\n`;
  await write(root, {
    'marketplace/README.md': mine,
    'marketplace/listing.json': '{ "title": "My notes", "summary": "Mine." }',
    'src/settings.ts': settings,
    'src/actions/archive.ts': `import { defineAction } from '@bitakit/core';
export default defineAction({ title: 'Archive', execute: () => {} });
`,
  });
  const result = await initMarketplacePage({ cwd: root, title: 'Other', summary: 'Other.' });
  assert.deepEqual(result.created, []);
  assert.deepEqual(result.updated, ['marketplace/README.md']);
  assert.ok(result.kept.includes('marketplace/listing.json'));
  // The listing is the person's: overrides are for a new file only.
  assert.equal(
    await read(root, 'marketplace/listing.json'),
    '{ "title": "My notes", "summary": "Mine." }',
  );
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /`notes\.archive` \(Archive\)/);
  assert.match(text, /\| Settings \| `notes\.pageSize` \|/);
  assert.match(text, /\| `notes\.pageSize` \| `20` \| user \|/);
  assert.doesNotMatch(text, /old table/);
  // Everything outside the markers is byte for byte what the person wrote.
  const outside = (value) =>
    Object.values(generatedBlocks).reduce((rest, { begin, end }) => {
      const from = rest.indexOf(begin);
      return rest.slice(0, from + begin.length) + rest.slice(rest.indexOf(end, from));
    }, value);
  assert.equal(outside(text), outside(mine));
  // Nothing more to refresh: the next run keeps it.
  assert.deepEqual((await initMarketplacePage({ cwd: root })).updated, []);
});

test('a page that is there already stays: its text, its listing, its pictures', async (t) => {
  const root = await project(
    pluginPackage({
      'marketplace/listing.json': { title: 'Field notes', needs: { setup: ['Add NOTES_KEY.'] } },
      'marketplace/readme.md': '# Field notes\n\nWritten by hand, without markers.\n',
      'marketplace/shots.json': { scenes: [{ name: 'list', path: '/notes', caption: 'The list' }] },
      'marketplace/screenshots/01-list.png': 'png',
    }),
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.deepEqual(result.created, [...skillFiles, mcpConfigFile]);
  assert.deepEqual(result.updated, ['package.json']);
  assert.deepEqual(result.kept, [
    'marketplace/listing.json',
    'marketplace/readme.md',
    'marketplace/shots.json',
  ]);
  assert.equal(
    await read(root, 'marketplace/readme.md'),
    '# Field notes\n\nWritten by hand, without markers.\n',
  );
  // A folder with pictures needs no placeholder file.
  await missing(root, 'marketplace/screenshots/.gitkeep');

  // Without a page text of its own, the outline follows what is there: the listing's title, its
  // setup steps, and the first picture of the folder.
  const { rm } = await import('node:fs/promises');
  await rm(path.join(root, 'marketplace/readme.md'));
  const again = await initMarketplacePage({ cwd: root });
  assert.deepEqual(again.created, ['marketplace/README.md']);
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /^# Field notes\n/);
  assert.match(text, /!\[What the picture shows\]\(screenshots\/01-list\.png\)/);
  assert.match(text, /## Set it up\n/);
});

test('the first picture of a new page text is the scene list’s first shot, with its caption', async (t) => {
  const root = await project(
    pluginPackage({
      'marketplace/shots.json': {
        scenes: [{ name: 'board', path: '/notes', caption: 'Notes on a board', shots: ['phone'] }],
      },
    }),
    t,
  );
  await initMarketplacePage({ cwd: root });
  assert.match(
    await read(root, 'marketplace/README.md'),
    /!\[Notes on a board\]\(screenshots\/01-board-phone\.png\)/,
  );
  // A scene list this command cannot read is left for `marketplace shots` to report.
  const broken = await project(pluginPackage({ 'marketplace/shots.json': '{ "scenes": ' }), t);
  const result = await initMarketplacePage({ cwd: broken });
  assert.ok(result.kept.includes('marketplace/shots.json'));
  assert.equal(await read(broken, 'marketplace/shots.json'), '{ "scenes": ');
  assert.doesNotMatch(await read(broken, 'marketplace/README.md'), /!\[/);
});

test('the title and the summary of a new listing: overrides, then what the package says', async (t) => {
  const titled = manifestText.replace(
    '"bitakit": { "plugin": "./plugin", "id": "notes" }',
    '"bitakit": { "plugin": "./plugin", "id": "notes", "title": "Team notes" }',
  );
  const root = await project(pluginPackage({ 'package.json': titled }), t);
  await initMarketplacePage({ cwd: root });
  assert.deepEqual(await json(root, 'marketplace/listing.json'), {
    title: 'Team notes',
    summary: 'Keep short notes beside your work and find them again.',
  });
  assert.match(await read(root, 'marketplace/README.md'), /^# Team notes\n/);

  const other = await project(pluginPackage({ 'package.json': titled }), t);
  await initMarketplacePage({ cwd: other, title: 'Pocket notes', summary: 'Write it down.' });
  assert.deepEqual(await json(other, 'marketplace/listing.json'), {
    title: 'Pocket notes',
    summary: 'Write it down.',
  });
  assert.match(await read(other, 'marketplace/README.md'), /^# Pocket notes\n/);

  // No description: the summary is there to fill in, never an invented sentence.
  const bare = await project(
    pluginPackage({
      'package.json': { name: 'bitakit-user-notes', bitakit: { plugin: './plugin' } },
    }),
    t,
  );
  await initMarketplacePage({ cwd: bare });
  assert.deepEqual(await json(bare, 'marketplace/listing.json'), {
    title: 'User notes',
    summary: '',
  });
});

test('.mcp.json: other servers and an existing entry stay; a file that is no object is left alone', async (t) => {
  const others = `{
\t"mcpServers": {
\t\t"docs": { "command": "npx", "args": ["-y", "docs-mcp"] }
\t}
}
`;
  const root = await project(pluginPackage({ [mcpConfigFile]: others }), t);
  const result = await initMarketplacePage({ cwd: root });
  assert.ok(result.updated.includes(mcpConfigFile));
  const text = await read(root, mcpConfigFile);
  // The file keeps its tabs and the other server its values; ours follows it.
  assert.ok(text.startsWith('{\n\t"mcpServers": {\n\t\t"docs": {'));
  assert.deepEqual(JSON.parse(text).mcpServers, {
    docs: { command: 'npx', args: ['-y', 'docs-mcp'] },
    [marketplaceMcpServer]: marketplaceMcpEntry(),
  });
  assert.match(text, /\n\t\t"bitakit-marketplace": \{\n\t\t\t"type": "http",/);

  // An entry of that name is the project's own: another address stays.
  const own = `{ "mcpServers": { "bitakit-marketplace": { "type": "http", "url": "http://localhost:3000/mcp" } } }`;
  const kept = await project(pluginPackage({ [mcpConfigFile]: own }), t);
  const second = await initMarketplacePage({ cwd: kept });
  assert.ok(second.kept.includes(mcpConfigFile));
  assert.equal(second.ok, true);
  assert.equal(await read(kept, mcpConfigFile), own);

  // A file without servers gains them.
  assert.deepEqual(await writeMcpConfig(await project({ [mcpConfigFile]: '{}' }, t)), {
    file: mcpConfigFile,
    state: 'updated',
  });

  // Not a JSON object: untouched, and the result says what to add by hand.
  for (const content of ['[]', '{ "mcpServers": ', '{ "mcpServers": [] }']) {
    const broken = await project(pluginPackage({ [mcpConfigFile]: content }), t);
    const third = await initMarketplacePage({ cwd: broken });
    assert.equal(third.ok, false, content);
    assert.ok(third.kept.includes(mcpConfigFile), content);
    assert.equal(third.problems.length, 1);
    assert.match(third.problems[0], /\.mcp\.json is not a JSON object with "mcpServers"/);
    assert.match(third.problems[0], /"bitakit-marketplace":\{"type":"http"/);
    assert.equal(await read(broken, mcpConfigFile), content);
    // Everything else was still written.
    assert.ok(third.created.includes('marketplace/listing.json'));
    assert.match(formatInit(third).join('\n'), /To fix:\n {2}- \.mcp\.json is not a JSON object/);
  }
});

test('a script of the same name is never overwritten; a package without scripts gains them', async (t) => {
  const mine = manifestText.replace(
    '"build": "bitakit build",',
    '"build": "bitakit build",\n    "shots": "node scripts/my-shots.mjs",',
  );
  const root = await project(pluginPackage({ 'package.json': mine }), t);
  const result = await initMarketplacePage({ cwd: root });
  assert.deepEqual(result.updated, ['package.json']);
  const manifest = await json(root, 'package.json');
  assert.equal(manifest.scripts.shots, 'node scripts/my-shots.mjs');
  assert.equal(manifest.scripts['page:check'], pageScripts['page:check']);
  assert.deepEqual(Object.keys(manifest.scripts), ['build', 'shots', 'test', 'page:check']);

  // Both there already: the file is not written at all.
  const both = mine.replace(
    '"test": "node --test tests/*.test.ts"',
    '"test": "node --test tests/*.test.ts",\n    "page:check": "echo mine"',
  );
  const full = await project(pluginPackage({ 'package.json': both }), t);
  assert.ok((await initMarketplacePage({ cwd: full })).kept.includes('package.json'));
  assert.equal(await read(full, 'package.json'), both);

  const none = await project(
    pluginPackage({
      'package.json':
        '{\n    "name": "bitakit-notes",\n    "bitakit": { "plugin": "./plugin" }\n}\n',
    }),
    t,
  );
  await initMarketplacePage({ cwd: none });
  assert.equal(
    await read(none, 'package.json'),
    '{\n    "name": "bitakit-notes",\n    "bitakit": {\n        "plugin": "./plugin"\n    },\n    "scripts": {\n        "shots": "bitakit marketplace shots",\n        "page:check": "bitakit marketplace check"\n    }\n}\n',
  );

  // "scripts" that is no object is reported, not replaced.
  const odd = await project(
    pluginPackage({
      'package.json':
        '{ "name": "bitakit-notes", "bitakit": { "plugin": "./plugin" }, "scripts": [] }',
    }),
    t,
  );
  const reported = await initMarketplacePage({ cwd: odd });
  assert.equal(reported.ok, false);
  assert.match(reported.problems[0], /"scripts" in package\.json is not an object/);
  assert.match(await read(odd, 'package.json'), /"scripts": \[\] \}$/);
});

test('an app is a starter: its home is the first scene and the dry run names --starter', async (t) => {
  const root = await project(
    nextApp({
      'package.json': {
        name: 'storefront',
        version: '1.0.0',
        description: 'A shop with a catalog, a cart and a checkout, ready to connect.',
        dependencies: { next: '16.0.0' },
        scripts: { dev: 'next dev' },
      },
      'src/plugins/catalog/ui/pages/index.tsx': 'export default function Page() {}\n',
    }),
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.sort, 'starter');
  assert.equal(result.ok, true);
  assert.deepEqual(result.created, [...pageFiles, ...skillFiles, mcpConfigFile]);
  assert.deepEqual(result.next, [
    'npx bitakit marketplace shots',
    'npx bitakit marketplace check',
    'npx bitakit publish --starter --dry-run',
  ]);
  assert.deepEqual(await json(root, 'marketplace/listing.json'), {
    title: 'Storefront',
    summary: 'A shop with a catalog, a cart and a checkout, ready to connect.',
  });
  assert.deepEqual(await json(root, 'marketplace/shots.json'), {
    scenes: [{ name: 'overview', path: '/' }],
  });
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /^# Storefront\n/);
  assert.match(text, /!\[What the picture shows\]\(screenshots\/01-overview-laptop\.png\)/);
  // An app has no build record: the block is there, empty, and nothing is invented for it.
  assert.match(
    text,
    new RegExp(`${generatedBlocks.provides.begin}\n${generatedBlocks.provides.end}`),
  );
  const { scripts } = await json(root, 'package.json');
  assert.deepEqual(scripts, { dev: 'next dev', ...pageScripts });
  // An app that has the app skill keeps its copy.
  const again = await initMarketplacePage({ cwd: root });
  assert.deepEqual(again.created, []);
  assert.deepEqual(again.updated, []);
});

test('a package without a screen gets an empty scene list and is not told to take pictures', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'bitakit-mailer',
        description: 'Send mail through your own SMTP server from any server operation.',
        bitakit: { plugin: './plugin' },
      },
      ...under('src', pluginFiles('mailer', { minimal: true })),
      'src/permissions.ts': `import { definePermissions } from '@bitakit/core';
export default definePermissions({ mail: ['send'] });
`,
    },
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.sort, 'headless');
  assert.deepEqual(await json(root, 'marketplace/shots.json'), { scenes: [] });
  assert.deepEqual(result.next, ['npx bitakit marketplace check', 'npx bitakit publish --dry-run']);
  const text = await read(root, 'marketplace/README.md');
  assert.doesNotMatch(text, /!\[/);
  // It declares permissions, so its page explains them.
  assert.match(text, /## Permissions\n\n<!-- One line per resource/);
  assert.doesNotMatch(text, /## Configuration/);
  assert.match(formatInit(result)[0], /^Marketplace page · No screen of its own$/);
});

test('a theme package is the sort theme: its pictures show the theme chosen under Settings → Themes', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'bitakit-ocean-theme',
        description: 'A calm blue theme for the whole app, light and dark.',
        bitakit: { plugin: './plugin' },
      },
      ...under('src', pluginFiles('ocean-theme', { minimal: true })),
      'src/themes/ocean.json': themeFile('ocean'),
    },
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.sort, 'theme');
  assert.deepEqual(await json(root, 'marketplace/shots.json'), {
    scenes: [
      {
        name: 'theme',
        path: '/settings/theme',
        caption: 'The Ocean theme, chosen under Settings → Themes',
        steps: themeSteps('Ocean'),
      },
    ],
  });
  assert.ok(result.next.some((command) => /marketplace shots/.test(command)));
  // "What you get" names the theme.
  assert.match(await read(root, 'marketplace/README.md'), /\| Themes +\| Ocean \(`ocean`\)/);
});

test('a skill package is the sort skill: no scene to photograph, its skills in "What you get"', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'bitakit-billing-skills',
        description: 'Teach coding agents how Acme billing works.',
        bitakit: { plugin: './plugin' },
      },
      'src/skills/acme-billing/SKILL.md':
        '---\nname: acme-billing\ndescription: Use when changing invoices.\n---\n\n# Billing\n',
    },
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.sort, 'skill');
  assert.deepEqual(await json(root, 'marketplace/shots.json'), { scenes: [] });
  assert.ok(!result.next.some((command) => /marketplace shots/.test(command)));
  assert.match(
    await read(root, 'marketplace/README.md'),
    /\| Agent skills +\| `acme-billing` — Use when changing invoices\. +\|/,
  );
  assert.match(formatInit(result)[0], /^Marketplace page · Skill$/);
});

test('--update replaces a skill copy nobody edited and keeps an edited one', async (t) => {
  const root = await project(pluginPackage(), t);
  const older = publishingSkillSource().map(([file, content]) => [
    file,
    file === 'SKILL.md' ? `${content}\nAn older closing line.\n` : content,
  ]);
  // As an older release installed it: stamped with the checksum of its own files.
  const stamp = { version: '0.1.0', checksum: skillChecksum(older) };
  for (const [file, content] of older) {
    const target = path.join(root, `.agents/skills/${publishingSkillName}`, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file === 'SKILL.md' ? stampSkill(content, stamp) : content);
  }
  const first = await initMarketplacePage({ cwd: root });
  const agentsCopy = `.agents/skills/${publishingSkillName}/SKILL.md`;
  const claudeCopy = `.claude/skills/${publishingSkillName}/SKILL.md`;
  assert.ok(first.kept.includes(agentsCopy));
  assert.ok(first.created.includes(claudeCopy));
  assert.match(await read(root, agentsCopy), /An older closing line\./);
  // The result says how to get the current one.
  assert.equal(first.next.at(-1), 'npx bitakit marketplace init --update');
  assert.match(formatInit(first).join('\n'), /Next:[\s\S]*npx bitakit marketplace init --update$/);

  // A team's own words in the other copy.
  await writeFile(path.join(root, claudeCopy), `${await read(root, claudeCopy)}\nOur own rule.\n`);
  const second = await initMarketplacePage({ cwd: root, update: true });
  assert.deepEqual(second.updated, [agentsCopy]);
  assert.ok(second.kept.includes(claudeCopy));
  assert.doesNotMatch(await read(root, agentsCopy), /An older closing line\./);
  assert.equal(readSkillStamp(await read(root, agentsCopy)).version, cliVersion);
  assert.match(await read(root, claudeCopy), /Our own rule\./);
  assert.ok(!second.next.includes('npx bitakit marketplace init --update'));
});

test('a listing that is not JSON stops the command before anything is written', async (t) => {
  const root = await project(pluginPackage({ 'marketplace/listing.json': '{ "title": ' }), t);
  const before = await snapshot(root);
  await assert.rejects(
    initMarketplacePage({ cwd: root }),
    /marketplace\/listing\.json is not valid JSON/,
  );
  assert.deepEqual(await snapshot(root), before);
});

test('a symbolic link named like a page file is kept: nothing is written through it', async (t) => {
  const mine = '# Notes\n\nThe page text a person wrote, kept under docs/ and linked in.\n';
  const root = await project(pluginPackage({ 'docs/page.md': mine }), t);
  await mkdir(path.join(root, 'marketplace'));
  // The page text lives elsewhere; the listing and the scene list point at files not there yet.
  await symlink('../docs/page.md', path.join(root, 'marketplace/README.md'));
  await symlink('../docs/listing.json', path.join(root, 'marketplace/listing.json'));
  await symlink('../docs/shots.json', path.join(root, 'marketplace/shots.json'));
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.kept.filter((file) => file.startsWith('marketplace/')),
    ['marketplace/listing.json', 'marketplace/README.md', 'marketplace/shots.json'],
  );
  assert.deepEqual(
    result.created.filter((file) => file.startsWith('marketplace/')),
    ['marketplace/screenshots/.gitkeep'],
  );
  // The person's text is what it was, and the links are still links to the same places.
  assert.equal(await read(root, 'docs/page.md'), mine);
  for (const [file, target] of [
    ['README.md', '../docs/page.md'],
    ['listing.json', '../docs/listing.json'],
    ['shots.json', '../docs/shots.json'],
  ]) {
    const link = path.join(root, 'marketplace', file);
    assert.ok((await lstat(link)).isSymbolicLink(), file);
    assert.equal(await readlink(link), target);
  }
  // Nothing appeared where the two other links lead.
  await missing(root, 'docs/listing.json');
  await missing(root, 'docs/shots.json');
  assert.doesNotMatch(formatInit(result).join('\n'), /Now write/);

  // The package's own README linked in as the page text (in another spelling) stays whole too.
  const own = '# @acme/bitakit-notes\n\nThe README a person wrote for npm.\n';
  const second = await project(pluginPackage({ 'README.md': own }), t);
  await mkdir(path.join(second, 'marketplace'));
  await symlink('../README.md', path.join(second, 'marketplace/Readme.md'));
  const again = await initMarketplacePage({ cwd: second });
  assert.ok(again.kept.includes('marketplace/Readme.md'));
  assert.ok(!again.created.some((file) => /readme\.md$/i.test(file)));
  assert.equal(await read(second, 'README.md'), own);
});

test('a folder that is neither a plugin package nor an app gets nothing and is told why', async (t) => {
  const source = under('src', pluginFiles('notes'));
  const shapes = {
    // Plugin source, but package.json does not say so yet.
    'no bitakit.plugin': { 'package.json': { name: 'bitakit-notes', version: '0.1.0' }, ...source },
    'a plain package': { 'package.json': { name: 'left-pad', scripts: { test: 'node test.js' } } },
    // The listing says something else than a starter.
    'another kind': {
      'package.json': { name: 'left-pad' },
      'marketplace/listing.json': { kind: 'bitakit.plugin', title: 'Left pad' },
    },
  };
  for (const [name, files] of Object.entries(shapes)) {
    const root = await project(files, t);
    const before = await snapshot(root);
    const lines = [];
    const result = await initMarketplacePage({ cwd: root, log: (line) => lines.push(line) });
    assert.deepEqual(
      { ...result, problems: result.problems.length },
      {
        version: 1,
        ok: false,
        sort: null,
        created: [],
        updated: [],
        kept: [],
        next: [],
        problems: 1,
      },
      name,
    );
    // What it lacks, and both ways out.
    assert.match(result.problems[0], /neither a plugin package nor an app/, name);
    assert.match(result.problems[0], /no "bitakit\.plugin" entry and no app framework/);
    assert.match(result.problems[0], /"bitakit": \{ "plugin": "\.\/plugin" \}/);
    assert.match(
      result.problems[0],
      /write \{ "kind": "bitakit\.starter" \} into marketplace\/listing\.json/,
    );
    assert.deepEqual(lines, [], name);
    assert.deepEqual(await snapshot(root), before, name);
    assert.deepEqual(formatInit(result).slice(0, 3), ['Marketplace page', '', 'To fix:']);
  }

  // From a subfolder the command climbs to the nearest package.json: still nothing is written.
  const outer = await project({ 'package.json': { name: 'left-pad' }, 'docs/notes.md': 'x' }, t);
  const before = await snapshot(outer);
  const climbed = await initMarketplacePage({ cwd: path.join(outer, 'docs') });
  assert.equal(climbed.ok, false);
  assert.deepEqual(await snapshot(outer), before);
  const cli = await bitakit(path.join(outer, 'docs'), 'marketplace', 'init', '--json');
  assert.equal(cli.code, 1);
  assert.equal(JSON.parse(cli.stdout).ok, false);
  assert.deepEqual(await snapshot(outer), before);

  // The way out the message names: an app without a framework at its root that says it is a
  // starter is started as one, as the page check reads the same folder.
  const marked = await project(
    {
      'package.json': { name: 'storefront', version: '1.0.0', description: 'A shop.' },
      'marketplace/listing.json': { kind: 'bitakit.starter' },
    },
    t,
  );
  const started = await initMarketplacePage({ cwd: marked });
  assert.equal(started.ok, true);
  assert.equal(started.sort, 'starter');
  assert.ok(started.created.includes('marketplace/README.md'));
  assert.ok(started.kept.includes('marketplace/listing.json'));
});

test('the first scenes are addresses a browser can open: no dynamic page, the settings page where it is served', async (t) => {
  const { 'src/ui/pages/index.tsx': page, ...withoutIndex } = pluginPackage();
  const root = await project(
    {
      ...withoutIndex,
      'src/ui/pages/[id].tsx': page,
      'src/ui/pages/list.tsx': page,
      'src/settings.ts': `import { defineSettings, setting } from '@bitakit/core';
export default defineSettings(
  { pageSize: setting({ default: 20 }) },
  { title: 'Notes', path: 'note-taking' },
);
`,
    },
    t,
  );
  await initMarketplacePage({ cwd: root });
  assert.deepEqual(await json(root, 'marketplace/shots.json'), {
    scenes: [
      { name: 'overview', path: '/notes/list' },
      { name: 'settings', path: '/settings/note-taking', shots: ['laptop'] },
    ],
  });
  const text = await read(root, 'marketplace/README.md');
  // The table lists every page the package has, the settings page by its own URL segment.
  assert.match(
    text,
    /\| Pages \| `\/notes\/\[id\]`, `\/notes\/list`, `\/settings\/note-taking` \|/,
  );
  assert.doesNotMatch(text, /\/settings\/notes`/);

  // Only dynamic pages: no overview scene is guessed.
  const { 'src/ui/pages/index.tsx': _index, ...dynamic } = pluginPackage();
  const only = await project({ ...dynamic, 'src/ui/pages/[id].tsx': page }, t);
  await initMarketplacePage({ cwd: only });
  assert.deepEqual(await json(only, 'marketplace/shots.json'), { scenes: [] });
});

test('a plugin package without a src folder starts an empty page instead of failing', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'bitakit-mailer',
        description: 'Send mail through your own SMTP server from any server operation.',
        bitakit: { plugin: './plugin' },
      },
      'dist/plugin.js': 'export default () => ({});\n',
    },
    t,
  );
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.ok, true);
  assert.equal(result.sort, 'headless');
  assert.deepEqual(result.created.slice(0, 4), pageFiles);
  assert.deepEqual(await json(root, 'marketplace/shots.json'), { scenes: [] });
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /^# Mailer\n/);
  // Nothing to list yet: the block is there, empty.
  assert.match(
    text,
    new RegExp(`${generatedBlocks.provides.begin}\n${generatedBlocks.provides.end}`),
  );
  assert.deepEqual(result.next, ['npx bitakit marketplace check', 'npx bitakit publish --dry-run']);
});

test('an Action flagged internal is not listed in "What you get"', async (t) => {
  const root = await project(
    pluginPackage({
      'src/actions/sync.ts': `import { defineAction } from '@bitakit/core';
export default defineAction({ title: 'Sync helper', internal: true, execute: () => {} });
`,
    }),
    t,
  );
  await initMarketplacePage({ cwd: root });
  const text = await read(root, 'marketplace/README.md');
  assert.match(text, /\| Actions \| `notes\.add` \(Add entry\)/);
  assert.doesNotMatch(text, /notes\.sync|Sync helper/);
});

test('with source files that cannot be read, the tables of an existing page text stay; a new text gets what was read', async (t) => {
  const unreadable = `import { defineSettings, setting } from '@bitakit/core';
const all = { pageSize: setting({ default: 20 }) };
export default defineSettings(all);
`;
  const root = await project(pluginPackage({ 'src/settings.ts': settings }), t);
  await initMarketplacePage({ cwd: root });
  const filled = await read(root, 'marketplace/README.md');
  assert.match(filled, /\| Settings \| `notes\.pageSize` \|/);
  assert.match(filled, /\| `notes\.pageSize` \| `20` \| user \|/);

  // The settings are still there, only no longer written as a literal: the record lacks them,
  // and filling from it would take the rows away.
  await write(root, {
    'src/settings.ts': unreadable,
    'src/actions/archive.ts': `import { defineAction } from '@bitakit/core';
export default defineAction({ title: 'Archive', execute: () => {} });
`,
  });
  const result = await initMarketplacePage({ cwd: root });
  assert.deepEqual(result.updated, []);
  assert.ok(result.kept.includes('marketplace/README.md'));
  assert.equal(result.ok, true);
  assert.equal(await read(root, 'marketplace/README.md'), filled);

  // Readable again: the tables follow the source, the new Action included.
  await write(root, { 'src/settings.ts': settings });
  const later = await initMarketplacePage({ cwd: root });
  assert.deepEqual(later.updated, ['marketplace/README.md']);
  assert.match(await read(root, 'marketplace/README.md'), /`notes\.archive` \(Archive\)/);

  // A page text that does not exist yet is started with what could be read.
  const fresh = await project(pluginPackage({ 'src/settings.ts': unreadable }), t);
  const first = await initMarketplacePage({ cwd: fresh });
  assert.ok(first.created.includes('marketplace/README.md'));
  const text = await read(fresh, 'marketplace/README.md');
  assert.match(text, /\| Actions \| `notes\.add` \(Add entry\)/);
  assert.match(text, /\| Pages \| `\/notes`, `\/settings\/notes` \|/);
  assert.doesNotMatch(text, /notes\.pageSize/);
});

test('the result as lines: what was created, what to write and what to run', async (t) => {
  const root = await project(pluginPackage(), t);
  const first = formatInit(await initMarketplacePage({ cwd: root }));
  assert.equal(first[0], 'Marketplace page · Feature with pages');
  assert.match(
    first.join('\n'),
    /Created:\n {2}- marketplace\/listing\.json\n {2}- marketplace\/README\.md\n/,
  );
  assert.match(first.join('\n'), /Updated:\n {2}- package\.json\n/);
  assert.match(
    first.join('\n'),
    /Now write the summary in marketplace\/listing\.json and the page text \(its notes say what each section holds\) in marketplace\/README\.md\.\nThe tables between the bitakit markers are generated/,
  );
  assert.match(
    first.join('\n'),
    /Next:\n {2}npx bitakit marketplace shots\n {2}npx bitakit marketplace check\n {2}npx bitakit publish --dry-run$/,
  );
  const second = formatInit(await initMarketplacePage({ cwd: root })).join('\n');
  assert.doesNotMatch(second, /Created:|Updated:|Now write/);
  assert.match(second, /Kept as they are:\n {2}- marketplace\/listing\.json\n/);
});

test('bitakit marketplace init prints the result, and --json its record', async (t) => {
  const root = await project(pluginPackage(), t);
  const first = await bitakit(root, 'marketplace', 'init', '--json');
  assert.equal(first.code, 0, first.stderr);
  const result = JSON.parse(first.stdout);
  assert.equal(result.version, 1);
  assert.equal(result.ok, true);
  assert.equal(result.sort, 'feature');
  assert.deepEqual(result.created.slice(0, 4), pageFiles);
  const second = await bitakit(root, 'marketplace', 'init', '--update');
  assert.equal(second.code, 0, second.stderr);
  assert.match(second.stdout, /Marketplace page · Feature with pages\n\nKept as they are:/);
  // Outside a project the failure has the commands' shape.
  const outside = await bitakit(path.parse(root).root, 'marketplace', 'init', '--json');
  assert.equal(outside.code, 1);
  assert.match(JSON.parse(outside.stdout).error.message, /No package\.json found/);
});

test('members are added to a JSON text; what is there keeps its values and its style', () => {
  // Two spaces, a nested object on its own lines.
  assert.equal(
    addJsonMembers('{\n  "a": {\n    "x": 1\n  }\n}\n', ['a'], { y: { z: [1, 2] } }),
    '{\n  "a": {\n    "x": 1,\n    "y": {\n      "z": [\n        1,\n        2\n      ]\n    }\n  }\n}\n',
  );
  // Windows line endings and four spaces stay.
  assert.equal(
    addJsonMembers('{\r\n    "a": {}\r\n}\r\n', ['a'], { y: true }),
    '{\r\n    "a": {\r\n        "y": true\r\n    }\r\n}\r\n',
  );
  // A path that does not exist yet is created at the end of the object.
  assert.equal(
    addJsonMembers('{\n\t"name": "x"\n}', ['a', 'b'], { c: 1 }),
    '{\n\t"name": "x",\n\t"a": {\n\t\t"b": {\n\t\t\t"c": 1\n\t\t}\n\t}\n}',
  );
  // The line a member is added to is laid out again; an empty file object opens up.
  assert.equal(
    addJsonMembers('{ "a": { "x": 1 } }', ['a'], { y: 'z' }),
    '{\n  "a": {\n    "x": 1,\n    "y": "z"\n  }\n}',
  );
  assert.equal(addJsonMembers('{}', [], { a: 1 }), '{\n  "a": 1\n}');
  // Nothing missing: the same text. A name that exists is never changed.
  const text = '{ "a": { "x": 1 } }';
  assert.equal(addJsonMembers(text, ['a'], { x: 2 }), text);
  // Not an object, not JSON, or the path leads through another value: undefined.
  for (const other of ['[]', '"text"', '{ "a": ', '{ // a comment\n "a": {} }', '{ "a": 1 }'])
    assert.equal(addJsonMembers(other, ['a'], { y: 1 }), undefined, other);
});
