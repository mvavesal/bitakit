import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  findingCatalog,
  pageSections,
  publishingSkillFiles,
  publishingSkillName,
} from '@bitakit/marketplace-format';
import {
  bundledSkillFiles,
  pluginFiles,
  publishingSkillPaths,
  publishingSkillSource,
  readSkillFiles,
  writeAppDevelopmentSkills,
  writePublishingSkills,
} from '../src/index.mjs';
import {
  cliVersion,
  inspectSkillCopy,
  readSkillStamp,
  skillChecksum,
  stampSkill,
  unstampSkill,
} from '../src/agent-skill.mjs';
import { checkMarketplacePage } from '../src/marketplace-check.mjs';
import { initMarketplacePage, pageScripts } from '../src/marketplace-init.mjs';
import { takeShots } from '../src/marketplace-shots.mjs';
import { marketplaceMcpEntry, marketplaceMcpServer, mcpConfigFile } from '../src/mcp-config.mjs';
import { publish } from '../src/publish.mjs';
import { bitakit, project, write } from './helpers.mjs';

const agentsSkill = `.agents/skills/${publishingSkillName}`;
const claudeSkill = `.claude/skills/${publishingSkillName}`;
const read = (root, file) => readFile(path.join(root, file), 'utf8');
const shipped = publishingSkillSource();
const inspect = (root, folder) => inspectSkillCopy(path.join(root, folder), shipped);

/** Writes a stamped skill copy as another release would have installed `files`. */
async function writeCopy(directory, files, version) {
  const sorted = [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const stamp = { version, checksum: skillChecksum(sorted) };
  await write(
    directory,
    Object.fromEntries(
      sorted.map(([file, content]) => [
        file,
        file === 'SKILL.md' ? stampSkill(content, stamp) : content,
      ]),
    ),
  );
}
/** The skill as an older release shipped it: another title and one reference since dropped. */
const olderSkill = () => [
  ...shipped.map(([file, content]) => [
    file,
    file === 'SKILL.md' ? content.replace(/^# .+$/m, '# Old title') : content,
  ]),
  ['references/retired.md', '# A reference this release dropped\n'],
];

test('the publishing skill is the guide of @bitakit/marketplace-format, under its own name', () => {
  assert.equal(publishingSkillName, 'bitakit-plugin-publishing');
  assert.deepEqual(publishingSkillPaths, [`${agentsSkill}/SKILL.md`, `${claudeSkill}/SKILL.md`]);
  assert.deepEqual(
    shipped,
    publishingSkillFiles.map(([file, content]) => [file, content]),
  );
  const names = shipped.map(([file]) => file);
  assert.equal(names[0], 'SKILL.md');
  for (const reference of [
    'checks',
    'ci',
    'human-steps',
    'listing',
    'mcp',
    'page-text',
    'pictures',
    'sorts',
    'updating',
  ])
    assert.ok(names.includes(`references/${reference}.md`), reference);
  // The installer copies skills as LF text, so a skill holds Markdown only.
  for (const [file, content] of shipped) {
    assert.match(file, /\.md$/, file);
    assert.doesNotMatch(content, /\r/, file);
  }
});

test('writePublishingSkills installs both copies with a stamp', async (t) => {
  const root = await project({ 'package.json': { name: 'price-badge' } }, t);
  const results = await writePublishingSkills(root);
  assert.deepEqual(
    results.map(({ file, state, change, created }) => [
      path.relative(root, file),
      state,
      change,
      created,
    ]),
    [
      [`${agentsSkill}/SKILL.md`, 'missing', 'installed', true],
      [`${claudeSkill}/SKILL.md`, 'missing', 'installed', true],
    ],
  );
  const text = await read(root, `${agentsSkill}/SKILL.md`);
  assert.deepEqual(readSkillStamp(text), { version: cliVersion, checksum: skillChecksum(shipped) });
  // Agent Skills frontmatter: the name first, the metadata map before the closing marker.
  assert.match(
    text,
    /^---\nname: bitakit-plugin-publishing\ndescription: .+\nmetadata:\n {2}bitakit-version: "[^"]+"\n {2}bitakit-checksum: "[0-9a-f]{64}"\n---\n/,
  );
  const [, source] = shipped.find(([file]) => file === 'SKILL.md');
  assert.doesNotMatch(source, /^metadata:/m, 'the installer owns the frontmatter metadata map');
  assert.equal(unstampSkill(text), source);
  for (const folder of [agentsSkill, claudeSkill]) {
    assert.deepEqual(await readSkillFiles(path.join(root, folder)), shipped, folder);
    assert.deepEqual(
      await inspect(root, folder),
      { checksum: skillChecksum(shipped), version: cliVersion, stamped: true, state: 'current' },
      folder,
    );
  }
  assert.equal(await read(root, `${claudeSkill}/SKILL.md`), text);
  // The list of checks is part of every copy: it is made from the check's own catalog.
  assert.match(await read(root, `${agentsSkill}/references/checks.md`), /`icon-missing`/);
});

test('a second run finds both copies current and writes nothing', async (t) => {
  const root = await project({ 'package.json': { name: 'price-badge' } }, t);
  await writePublishingSkills(root);
  const file = path.join(root, agentsSkill, 'SKILL.md');
  const before = { text: await readFile(file, 'utf8'), time: (await stat(file)).mtimeMs };
  for (const update of [false, true]) {
    const results = await writePublishingSkills(root, { update });
    assert.deepEqual(
      results.map(({ state, change, created, stamped }) => [state, change, created, stamped]),
      [
        ['current', undefined, false, true],
        ['current', undefined, false, true],
      ],
      `update: ${update}`,
    );
  }
  assert.equal(await readFile(file, 'utf8'), before.text);
  assert.equal((await stat(file)).mtimeMs, before.time, 'not written again');
});

test('an edited copy is kept whole, with and without update', async (t) => {
  const root = await project({ 'package.json': { name: 'price-badge' } }, t);
  await writePublishingSkills(root);
  const pictures = await read(root, `${agentsSkill}/references/pictures.md`);
  const edited = `${pictures}\nOur covers use the team's template.\n`;
  await write(path.join(root, agentsSkill), { 'references/pictures.md': edited });
  // A copy without its SKILL.md is installed again; the other one is not touched.
  await rm(path.join(root, claudeSkill), { recursive: true });
  for (const update of [false, true]) {
    const results = await writePublishingSkills(root, { update });
    assert.deepEqual(
      results.map(({ state, change }) => [state, change]),
      update
        ? [
            ['edited', undefined],
            ['current', undefined],
          ]
        : [
            ['edited', undefined],
            ['missing', 'installed'],
          ],
      `update: ${update}`,
    );
    assert.equal(await read(root, `${agentsSkill}/references/pictures.md`), edited);
  }
  assert.deepEqual(await readSkillFiles(path.join(root, claudeSkill)), shipped);
  // A file a team added makes the copy theirs as well; so does a changed SKILL.md.
  await write(path.join(root, claudeSkill), { 'references/house-style.md': '# House style\n' });
  assert.equal((await inspect(root, claudeSkill)).state, 'edited');
  const [result] = (await writePublishingSkills(root, { update: true })).slice(1);
  assert.deepEqual([result.state, result.change], ['edited', undefined]);
  assert.equal(await read(root, `${claudeSkill}/references/house-style.md`), '# House style\n');
});

test('update refreshes an unedited older copy and keeps a newer one', async (t) => {
  const root = await project({ 'package.json': { name: 'price-badge' } }, t);
  await writeCopy(path.join(root, agentsSkill), olderSkill(), '0.1.0');
  await writeCopy(path.join(root, claudeSkill), olderSkill(), '99.0.0');
  // Without the flag nothing existing changes, even a stale copy.
  let results = await writePublishingSkills(root);
  assert.deepEqual(
    results.map(({ state, change, version }) => [state, change, version]),
    [
      ['outdated', undefined, '0.1.0'],
      ['newer', undefined, '99.0.0'],
    ],
  );
  assert.match(await read(root, `${agentsSkill}/SKILL.md`), /^# Old title$/m);

  results = await writePublishingSkills(root, { update: true });
  assert.deepEqual(
    results.map(({ state, change, version }) => [state, change, version]),
    [
      ['outdated', 'updated', '0.1.0'],
      ['newer', undefined, '99.0.0'],
    ],
  );
  // The whole folder was replaced: the dropped reference is gone, the stamp is this release's.
  assert.deepEqual(await readSkillFiles(path.join(root, agentsSkill)), shipped);
  assert.equal(readSkillStamp(await read(root, `${agentsSkill}/SKILL.md`)).version, cliVersion);
  assert.equal((await inspect(root, agentsSkill)).state, 'current');
  assert.match(await read(root, `${claudeSkill}/references/retired.md`), /dropped/);

  // An unstamped copy with the shipped files only gains the stamp; one that differs is a team's.
  await rm(path.join(root, claudeSkill), { recursive: true });
  await write(path.join(root, claudeSkill), Object.fromEntries(shipped));
  results = await writePublishingSkills(root, { update: true });
  assert.deepEqual(
    results.map(({ state, change }) => [state, change]),
    [
      ['current', undefined],
      ['current', 'stamped'],
    ],
  );
  assert.equal(
    await read(root, `${claudeSkill}/SKILL.md`),
    await read(root, `${agentsSkill}/SKILL.md`),
  );
  await write(path.join(root, claudeSkill), { 'SKILL.md': '# Team skill\n' });
  results = await writePublishingSkills(root, { update: true });
  assert.deepEqual([results[1].state, results[1].change], ['edited', undefined]);
  assert.equal(await read(root, `${claudeSkill}/SKILL.md`), '# Team skill\n');
});

test('the publishing skill and the app skill live side by side', async (t) => {
  const root = await project({ 'package.json': { name: 'price-badge' } }, t);
  await writeAppDevelopmentSkills(root);
  await writePublishingSkills(root);
  const app = '.agents/skills/bitakit-app-development';
  assert.deepEqual(await readSkillFiles(path.join(root, app)), await bundledSkillFiles());
  assert.deepEqual(await readSkillFiles(path.join(root, agentsSkill)), shipped);
  // Each is inspected against its own files, and updating one leaves the other alone.
  assert.equal((await inspectSkillCopy(path.join(root, app))).state, 'current');
  assert.equal((await inspect(root, agentsSkill)).state, 'current');
  await writeCopy(path.join(root, agentsSkill), olderSkill(), '0.1.0');
  const before = await read(root, `${app}/SKILL.md`);
  assert.deepEqual(
    (await writeAppDevelopmentSkills(root, { update: true })).map(({ change }) => change),
    [undefined, undefined],
  );
  assert.equal(
    (await inspect(root, agentsSkill)).state,
    'outdated',
    "not the app skill's to update",
  );
  assert.equal((await writePublishingSkills(root, { update: true }))[0].change, 'updated');
  assert.equal(await read(root, `${app}/SKILL.md`), before);
  // The skill sends a reader to the app skill by the name that skill is installed under.
  const [, skill] = shipped.find(([file]) => file === 'SKILL.md');
  assert.match(skill, /`bitakit-app-development`/);
  assert.match(before, /^name: bitakit-app-development$/m);
});

// --- The commands the texts name are the ones this CLI registers. ---

const helps = new Map();
/** What `bitakit <path> --help` lists: the commands and the long options of a command. */
async function registered(...commandPath) {
  const key = commandPath.join(' ');
  if (!helps.has(key)) {
    const { code, stdout, stderr } = await bitakit(tmpdir(), ...commandPath, '--help');
    assert.equal(code, 0, stderr);
    const part = (title) =>
      new RegExp(`^${title}:\\n((?: .*\\n?)+)`, 'm').exec(stdout)?.[1].split('\n') ?? [];
    helps.set(key, {
      commands: new Set(
        part('Commands')
          .map((line) => /^ {2}([a-z][\w-]*)/.exec(line)?.[1])
          .filter((name) => name && name !== 'help'),
      ),
      options: new Set(
        part('Options').flatMap((line) => {
          const flag = /^ {2}(?:-\w, )?(--[\w-]+)/.exec(line)?.[1];
          return flag ? [flag] : [];
        }),
      ),
    });
  }
  return helps.get(key);
}

/** Every piece of code in a text: the lines of its code blocks and its inline code. */
function codeOf(content) {
  const fence = /^(`{3,})(\w*)\n([\s\S]*?)\n\1$/gm;
  const lines = [...content.matchAll(fence)].flatMap(([, , , body]) => body.split('\n'));
  const inline = [...content.replace(fence, '').matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
  return [...lines, ...inline];
}
/** The `bitakit` commands a piece of code runs: `{ words, options }` after the program's name. */
function bitakitCommands(code) {
  return [...code.matchAll(/(?:^|[\s"'(])bitakit ([a-z][^#`]*)/g)].map(([, rest]) => {
    const tokens = rest
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/[:.,;)]+$/, ''));
    const firstOption = tokens.findIndex((token) => token.startsWith('-'));
    return {
      words: tokens.slice(0, firstOption < 0 ? tokens.length : firstOption),
      options: tokens.filter((token) => token.startsWith('--')).map((token) => token.split('=')[0]),
    };
  });
}

test('every bitakit command and option the texts name is registered', async () => {
  const top = await registered();
  for (const name of ['publish', 'login', 'whoami', 'marketplace', 'build', 'doctor', 'shell'])
    assert.ok(top.commands.has(name), `this test reads the help: ${name}`);
  const seen = new Set();
  for (const [file, content] of publishingSkillFiles)
    for (const code of codeOf(content))
      for (const { words, options } of bitakitCommands(code)) {
        const [first, second] = words;
        assert.ok(top.commands.has(first), `${file}: bitakit ${first} (in "${code}")`);
        let command = [first];
        const group = await registered(first);
        if (group.commands.size) {
          // A command group: the next word is one of its commands.
          assert.ok(
            group.commands.has(second),
            `${file}: bitakit ${first} ${second} (in "${code}")`,
          );
          command = [first, second];
        }
        const known = (await registered(...command)).options;
        for (const option of options)
          assert.ok(known.has(option), `${file}: bitakit ${command.join(' ')} ${option}`);
        seen.add([...command, ...options].join(' '));
      }
  // The path of the skill is covered: these are read from the texts, not listed by this test.
  for (const expected of [
    'marketplace init',
    'marketplace shots --sheet',
    'marketplace shots --scene',
    'marketplace shots --only',
    'marketplace shots --url',
    'marketplace shots --json',
    'marketplace check',
    'marketplace check --json',
    'marketplace status',
    'marketplace status --json',
    'marketplace open',
    'marketplace pull',
    'marketplace pull --dry-run',
    'publish',
    'publish --dry-run',
    'publish --dry-run --json',
    'publish --submit',
    'publish --yes --json',
    'publish --page',
    'publish --starter',
    'login',
    'whoami',
    'doctor',
    'build',
    'shell use',
  ])
    assert.ok(seen.has(expected), `the texts name: bitakit ${expected}`);
  // What does not exist is not named: a cover or icon command, a verify command.
  const marketplace = await registered('marketplace');
  assert.deepEqual([...marketplace.commands].sort(), [
    'check',
    'init',
    'open',
    'pull',
    'shots',
    'status',
  ]);
});

let generatorHelp;
/** The long options of the package generator (`npm create @bitakit/app`), read from its help. */
async function generatorOptions() {
  generatorHelp ??= promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('../../create-app/src/cli.mjs', import.meta.url)),
    '--help',
  ]);
  const { stdout } = await generatorHelp;
  return new Set([...stdout.matchAll(/^ {2}(?:-\w, )?(--[\w-]+)/gm)].map((match) => match[1]));
}

test('every option the texts name alone belongs to a command of the path', async () => {
  const commands = [
    ['publish'],
    ['login'],
    ['marketplace', 'init'],
    ['marketplace', 'shots'],
    ['marketplace', 'check'],
    ['marketplace', 'status'],
    ['marketplace', 'open'],
    ['marketplace', 'pull'],
  ];
  const options = new Set();
  for (const command of commands)
    for (const option of (await registered(...command)).options) options.add(option);
  // The generator's own options for a plugin package.
  const generator = await generatorOptions();
  for (const option of ['--plugin', '--summary']) {
    assert.ok(generator.has(option), `the generator has ${option}`);
    options.add(option);
  }
  let count = 0;
  const named = new Set();
  for (const [file, content] of publishingSkillFiles)
    for (const code of codeOf(content)) {
      const alone = /^(--[a-z][\w-]*)(?: .+)?$/.exec(code)?.[1];
      if (!alone) continue;
      assert.ok(options.has(alone), `${file}: ${alone}`);
      named.add(alone);
      count += 1;
    }
  assert.ok(count >= 10, `${count} options are named alone`);
  assert.ok(named.has('--summary'), 'the texts name the generator option for the summary');
});

test('the generator command of the texts uses options the generator has', async () => {
  const generator = await generatorOptions();
  let count = 0;
  for (const [file, content] of publishingSkillFiles)
    for (const code of codeOf(content)) {
      const call = /npm create @bitakit\/app@latest (.*)$/.exec(code.split('#')[0])?.[1];
      if (call === undefined) continue;
      const [, own = ''] = call.split(' -- ');
      const options = own.split(/\s+/).filter((token) => token.startsWith('--'));
      assert.ok(options.includes('--plugin'), `${file}: a plugin package is made with --plugin`);
      for (const option of options) assert.ok(generator.has(option), `${file}: ${option}`);
      count += 1;
    }
  assert.ok(count >= 1, 'the texts show how a package is created');
});

// --- What the texts say the commands do is what they do. ---

/** The made-up plugin of the texts as a package: the example feature, the placeholder summary. */
const priceBadge = (extra = {}) => ({
  'package.json': {
    name: 'price-badge',
    version: '0.1.0',
    description: 'Price badge plugin for BitaKit apps.',
    type: 'module',
    files: ['dist', 'README.md'],
    bitakit: { plugin: './plugin', id: 'price-badge' },
    scripts: { build: 'bitakit build' },
    license: 'MIT',
  },
  ...Object.fromEntries(
    Object.entries(pluginFiles('price-badge')).map(([file, content]) => [`src/${file}`, content]),
  ),
  ...extra,
});
/** One text of the skill, its whitespace made one space so a wrapped sentence still matches. */
const flatText = (file) =>
  publishingSkillFiles.find(([name]) => name === file)[1].replace(/\s+/g, ' ');
/** The names in inline code of a piece of text, in order. */
const namesIn = (part) => [...part.matchAll(/`(\w+)`/g)].map((match) => match[1]);
/** npm as a function that has never heard of the package; `asked` collects the addresses. */
const noNpm = (asked = []) =>
  Object.assign(
    async (url) => {
      asked.push(String(url));
      return { status: 404, ok: false };
    },
    { asked },
  );

test('marketplace init writes what the texts say a page starts with, and replaces nothing', async (t) => {
  const root = await project(priceBadge(), t);
  const result = await initMarketplacePage({ cwd: root });
  assert.equal(result.ok, true);
  const skill = flatText('SKILL.md');
  const start = [
    'marketplace/listing.json',
    'marketplace/README.md',
    'marketplace/shots.json',
    mcpConfigFile,
  ];
  for (const file of start) {
    assert.ok(skill.includes(`\`${file}\``), `SKILL.md names ${file}`);
    assert.ok(result.created.includes(file), `init writes ${file}`);
  }
  // "this skill": both copies.
  for (const file of publishingSkillPaths) assert.ok(result.created.includes(file), file);
  // "Both add the scripts": short names for the pictures command and the check.
  assert.deepEqual(pageScripts, {
    shots: 'bitakit marketplace shots',
    'page:check': 'bitakit marketplace check',
  });
  const { scripts } = JSON.parse(await read(root, 'package.json'));
  for (const [name, command] of Object.entries(pageScripts)) {
    assert.ok(skill.includes(`\`npm run ${name}\``), `SKILL.md names npm run ${name}`);
    assert.equal(scripts[name], command);
  }
  assert.equal(scripts.build, 'bitakit build');

  // "it never replaces a file": a page that was worked on stays as it is.
  await write(root, {
    'marketplace/listing.json': { title: 'Price badge', summary: 'Mine.' },
    'marketplace/shots.json': { scenes: [{ name: 'mine', path: '/price-badge' }] },
    'marketplace/README.md': '# Price badge\n\nMine.\n',
  });
  const before = await Promise.all(start.map((file) => read(root, file)));
  const again = await initMarketplacePage({ cwd: root });
  assert.deepEqual(again.created, []);
  assert.deepEqual(await Promise.all(start.map((file) => read(root, file))), before);
});

test("the project's MCP config of mcp.md is the one marketplace init writes", async (t) => {
  const root = await project(priceBadge(), t);
  await initMarketplacePage({ cwd: root });
  const content = publishingSkillFiles.find(([name]) => name === 'references/mcp.md')[1];
  const shown = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(content)[1]);
  assert.deepEqual(shown, { mcpServers: { [marketplaceMcpServer]: marketplaceMcpEntry() } });
  assert.deepEqual(JSON.parse(await read(root, mcpConfigFile)), shown);
  assert.ok(content.includes(`server name \`${marketplaceMcpServer}\``));
  assert.ok(
    content.includes(
      `claude mcp add --transport http ${marketplaceMcpServer} ${shown.mcpServers[marketplaceMcpServer].url}`,
    ),
  );
  // "Other servers in the file stay, and so does an entry of this name that is there already."
  const own = { mcpServers: { other: { type: 'http', url: 'https://example.com/mcp' } } };
  const second = await project(priceBadge({ [mcpConfigFile]: own }), t);
  await initMarketplacePage({ cwd: second });
  const merged = JSON.parse(await read(second, mcpConfigFile));
  assert.deepEqual(merged.mcpServers.other, own.mcpServers.other);
  assert.deepEqual(merged.mcpServers[marketplaceMcpServer], marketplaceMcpEntry());
  const kept = {
    mcpServers: { [marketplaceMcpServer]: { type: 'http', url: 'https://example.com/own' } },
  };
  const third = await project(priceBadge({ [mcpConfigFile]: kept }), t);
  await initMarketplacePage({ cwd: third });
  assert.deepEqual(JSON.parse(await read(third, mcpConfigFile)), kept);
});

test('a new page text has the outline of page-text.md without the sections that do not apply', async (t) => {
  const root = await project(priceBadge(), t);
  const init = await initMarketplacePage({ cwd: root });
  const guide = flatText('references/page-text.md');
  const optional = ['Set it up', 'Configuration', 'Permissions'];
  assert.ok(
    guide.includes(
      `It leaves out ${optional
        .map((title) => `"${title}"`)
        .join(', ')
        .replace(/, ([^,]+)$/, ' and $1')} while the package has nothing for them`,
    ),
  );
  const headings = (await read(root, 'marketplace/README.md'))
    .split('\n')
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3));
  assert.deepEqual(
    headings,
    pageSections.map((section) => section.title).filter((title) => !optional.includes(title)),
  );
  // "Until npx bitakit marketplace shots has written that file, the check answers …"
  assert.ok(
    guide.includes(
      'Until `npx bitakit marketplace shots` has written that file, the check answers `text-picture-not-listed`.',
    ),
  );
  const check = await checkMarketplacePage({ cwd: root, offline: true });
  const names = check.findings.map((finding) => finding.name);
  assert.ok(names.includes('text-picture-not-listed'));
  // Every name the command answers is one checks.md explains.
  const explained = flatText('references/checks.md');
  for (const name of names) {
    assert.ok(name.split(':')[0] in findingCatalog || name in findingCatalog, name);
    assert.ok(explained.includes(`\`${name.split(':')[0]}`), `checks.md explains ${name}`);
  }
  // sorts.md: the sort is read, and the commands answer it as `sort`.
  assert.ok(flatText('references/sorts.md').includes('answer it as `sort`'));
  assert.equal(init.sort, 'feature');
  assert.equal(check.sort, 'feature');
  assert.equal((await takeShots({ cwd: root, only: ['nothing'] })).sort, 'feature');
  // SKILL.md: "exit 0 when the page is ready", so a page that is not ready exits with 1.
  assert.equal(check.ready, false);
  const run = await bitakit(root, 'marketplace', 'check', '--offline', '--json');
  assert.equal(run.code, 1, run.stderr);
  assert.equal(JSON.parse(run.stdout).ready, false);
});

test('marketplace shots answers the fields pictures.md names', async (t) => {
  const guide = flatText('references/pictures.md');
  const answer = /`--json` answers `\{ ([\w, ]+) \}`/.exec(guide)[1].split(', ');
  // No scene list yet: a problem, the whole answer, exit code 1, and no browser is needed.
  const root = await project(priceBadge(), t);
  const result = await takeShots({ cwd: root });
  assert.deepEqual(Object.keys(result), answer);
  assert.equal(result.ok, false);
  assert.equal(result.problems.length, 1);
  assert.ok(
    guide.includes(
      '`ok` is false while any problem is left, and the command then exits with code 1.',
    ),
  );
  const run = await bitakit(root, 'marketplace', 'shots', '--json');
  assert.equal(run.code, 1, run.stderr);
  assert.deepEqual(Object.keys(JSON.parse(run.stdout)), answer);
  // One shot's fields, as the command's source records them.
  const source = await readFile(new URL('../src/marketplace-shots.mjs', import.meta.url), 'utf8');
  const entry = /const entry = \{\n([\s\S]*?)\n\s*\};/.exec(source)[1];
  const fields = [...entry.matchAll(/^\s*(\w+)[:,]/gm)].map((match) => match[1]);
  assert.deepEqual(
    namesIn(/Each shot has its (.+?) and the command/.exec(guide)[1]).filter(
      (name) => name !== 'ok',
    ),
    fields,
  );
  // "the command exits with code 2 and prints the commands that install it"
  assert.ok(
    guide.includes('the command exits with code 2 and prints the commands that install it'),
  );
  await initMarketplacePage({ cwd: root });
  const missing = await bitakit(root, 'marketplace', 'shots');
  assert.equal(missing.code, 2, missing.stdout);
  assert.match(
    missing.stderr,
    /npm install --save-dev playwright\n\s+npx playwright install chromium/,
  );
});

test('a dry run answers what listing.md says and asks only npm', async (t) => {
  const root = await project(priceBadge(), t);
  await initMarketplacePage({ cwd: root });
  const guide = flatText('references/listing.md');
  const sentence = /The `--json` answer holds (.+?): fix every one\./.exec(guide)[1];
  assert.deepEqual(namesIn(sentence), [
    'ok',
    'listing',
    'files',
    'hints',
    'ignored',
    'check',
    'issues',
  ]);
  const npm = noNpm();
  const dry = await publish({ cwd: root, dryRun: true, env: {}, fetch: npm });
  assert.equal(dry.ok, true);
  for (const key of ['ok', 'listing', 'files', 'hints', 'ignored', 'check'])
    assert.ok(key in dry, key);
  assert.equal('issues' in dry, false);
  // "`ready` and `findings`, the list of npx bitakit marketplace check"
  const check = await checkMarketplacePage({ cwd: root, offline: true });
  assert.equal(dry.check.ready, check.ready);
  assert.deepEqual(
    dry.check.findings.map((finding) => finding.name).filter((name) => name !== 'not-on-npm'),
    check.findings.map((finding) => finding.name),
  );
  // "Nothing is sent and nothing is written": npm is asked whether the version is there, no one else.
  assert.ok(npm.asked.length >= 1);
  for (const url of npm.asked) assert.match(url, /^https:\/\/registry\.npmjs\.org\/price-badge\//);
  assert.deepEqual(dry.wrote, []);
  // The scene list is a tool file: a dry run may name it as no part of the page, and nothing else.
  assert.ok(
    guide.includes('A dry run may name it among the files that are not part of the page; keep it.'),
  );
  assert.deepEqual(
    dry.ignored.filter((file) => file !== 'marketplace/shots.json'),
    [],
  );
  assert.equal(
    dry.files.some((entry) => entry.path.endsWith('shots.json')),
    false,
  );
  // "A typed fact that differs from the package is an error."
  const typed = JSON.parse(await read(root, 'marketplace/listing.json'));
  await write(root, { 'marketplace/listing.json': { ...typed, version: '9.9.9' } });
  const differs = await publish({ cwd: root, dryRun: true, env: {}, fetch: noNpm() });
  assert.equal(differs.ok, false);
  assert.ok(differs.issues.length >= 1);
});
