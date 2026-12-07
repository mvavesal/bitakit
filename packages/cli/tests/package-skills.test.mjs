import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { readSkillDefinition, writePackageSkills } from '../src/index.mjs';
import { readSkillStamp } from '../src/agent-skill.mjs';
import { bitakit, link, nextApp, project, write } from './helpers.mjs';

const read = (root, file) => readFile(path.join(root, file), 'utf8');
const skill = (name, body = `# ${name}\n`) =>
  `---\nname: ${name}\ndescription: Use when working on ${name}.\n---\n\n${body}`;
/** An installed plugin package as `bitakit build` leaves it: its skills in dist/skills. */
const builtPackage = (name, id, version, skills) => ({
  [`node_modules/${name}/package.json`]: {
    name,
    version,
    exports: { './package.json': './package.json', './plugin': './dist/plugin.js' },
    bitakit: { plugin: './plugin', id },
  },
  [`node_modules/${name}/dist/plugin.js`]: `export default () => ({ id: ${JSON.stringify(id)} });\n`,
  ...Object.fromEntries(
    Object.entries(skills).map(([file, content]) => [
      `node_modules/${name}/dist/skills/${file}`,
      content,
    ]),
  ),
});

test('package and plugin skills go into both agent folders, stamped with their source', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'demo',
        version: '2.0.0',
        dependencies: { '@acme/billing': '1.2.0', '@acme/words': '1.0.0' },
      },
      ...builtPackage('@acme/billing', 'billing', '1.2.0', {
        'acme-billing/SKILL.md': skill('acme-billing', '# Billing\n\nSee references/api.md.\n'),
        'acme-billing/references/api.md': '# API\n',
        'acme-billing/README.md': '# For people browsing the package\n',
        'shared-words/SKILL.md': skill('shared-words'),
      }),
      ...builtPackage('@acme/words', 'words', '1.0.0', {
        'shared-words/SKILL.md': skill('shared-words'),
        'broken/SKILL.md': '# No frontmatter\n',
      }),
      'src/plugins/brand/actions/hello.ts': 'export default {};\n',
      'src/plugins/brand/skills/brand-voice/SKILL.md': skill('brand-voice'),
    },
    t,
  );
  const first = await writePackageSkills(root);
  assert.deepEqual(
    first.skills.map(({ file, change, source }) => [path.relative(root, file), change, source]),
    [
      ['.agents/skills/acme-billing/SKILL.md', 'installed', '@acme/billing'],
      ['.claude/skills/acme-billing/SKILL.md', 'installed', '@acme/billing'],
      ['.agents/skills/brand-voice/SKILL.md', 'installed', 'plugin:brand'],
      ['.claude/skills/brand-voice/SKILL.md', 'installed', 'plugin:brand'],
    ],
  );
  // The skill's files as shipped, without the README, stamped with the package and its version.
  for (const folder of ['.agents', '.claude']) {
    const text = await read(root, `${folder}/skills/acme-billing/SKILL.md`);
    assert.deepEqual(readSkillStamp(text), {
      version: '1.2.0',
      checksum: readSkillStamp(text).checksum,
      source: '@acme/billing',
    });
    assert.equal(await read(root, `${folder}/skills/acme-billing/references/api.md`), '# API\n');
    await assert.rejects(access(path.join(root, folder, 'skills/acme-billing/README.md')));
  }
  assert.deepEqual(
    readSkillStamp(await read(root, '.agents/skills/brand-voice/SKILL.md')).source,
    'plugin:brand',
  );
  // Two packages ship "shared-words": neither is copied and the clash names both.
  await assert.rejects(access(path.join(root, '.agents/skills/shared-words')));
  assert.deepEqual(
    first.problems.map(({ file, reason }) => [path.relative(root, file), reason]),
    [
      [
        'node_modules/@acme/words/dist/skills/broken/SKILL.md',
        'Invalid skill node_modules/@acme/words/dist/skills/broken/SKILL.md: SKILL.md starts with YAML frontmatter between two "---" lines that holds name and description.',
      ],
      [
        '.agents/skills/shared-words/SKILL.md',
        'the skill "shared-words" comes from @acme/billing and @acme/words; neither is copied. Keep one of the packages, or rename the skill in one of them.',
      ],
      [
        '.claude/skills/shared-words/SKILL.md',
        'the skill "shared-words" comes from @acme/billing and @acme/words; neither is copied. Keep one of the packages, or rename the skill in one of them.',
      ],
    ],
  );

  // A newer release of the package: an unedited copy follows with --update, an edited one stays.
  const edited = `${await read(root, '.claude/skills/acme-billing/SKILL.md')}\nA team note.\n`;
  await write(root, {
    '.claude/skills/acme-billing/SKILL.md': edited,
    'node_modules/@acme/billing/package.json': {
      name: '@acme/billing',
      version: '1.3.0',
      exports: { './package.json': './package.json', './plugin': './dist/plugin.js' },
      bitakit: { plugin: './plugin', id: 'billing' },
    },
    'node_modules/@acme/billing/dist/skills/acme-billing/SKILL.md': skill(
      'acme-billing',
      '# Billing 1.3\n',
    ),
  });
  const plain = await writePackageSkills(root);
  assert.deepEqual(
    plain.skills.filter((item) => item.skill === 'acme-billing').map((item) => item.state),
    ['outdated', 'edited'],
    'without update nothing is replaced',
  );
  const updated = await writePackageSkills(root, { update: true });
  assert.deepEqual(
    updated.skills
      .filter((item) => item.skill === 'acme-billing')
      .map(({ state, change }) => [state, change]),
    [
      ['outdated', 'updated'],
      ['edited', undefined],
    ],
  );
  assert.match(await read(root, '.agents/skills/acme-billing/SKILL.md'), /# Billing 1\.3/);
  assert.equal(
    readSkillStamp(await read(root, '.agents/skills/acme-billing/SKILL.md')).version,
    '1.3.0',
  );
  assert.equal(await read(root, '.claude/skills/acme-billing/SKILL.md'), edited);

  // A copy another source installed is never replaced, even unedited and with --update.
  await rm(path.join(root, 'node_modules/@acme/words'), { recursive: true });
  await write(root, {
    'package.json': {
      name: 'demo',
      version: '2.0.0',
      dependencies: { '@acme/billing': '1.3.0', '@acme/brand': '1.0.0' },
    },
    ...builtPackage('@acme/brand', 'brand-package', '1.0.0', {
      'brand-voice/SKILL.md': skill('brand-voice', '# From the package\n'),
    }),
  });
  await rm(path.join(root, 'src/plugins/brand'), { recursive: true });
  const moved = await writePackageSkills(root, { update: true });
  assert.deepEqual(
    moved.skills
      .filter((item) => item.skill === 'brand-voice')
      .map(({ state, from, change }) => [state, from, change]),
    [
      ['other', 'plugin:brand', undefined],
      ['other', 'plugin:brand', undefined],
    ],
  );
  assert.doesNotMatch(await read(root, '.agents/skills/brand-voice/SKILL.md'), /From the package/);
  // The clash is gone with the second package: shared-words is now copied.
  assert.ok(moved.skills.some((item) => item.skill === 'shared-words' && item.change));
});

test('a skill is the Agent Skills format: frontmatter name as its folder and a description', async (t) => {
  const root = await project(
    {
      'skills/good/SKILL.md': skill('good'),
      'skills/other/SKILL.md': skill('good'),
      'skills/bitakit-app-development/SKILL.md': skill('bitakit-app-development'),
      'skills/stamped/SKILL.md':
        '---\nname: stamped\ndescription: Use it.\nmetadata:\n  team: billing\n---\n',
      'skills/quiet/SKILL.md': '---\nname: quiet\n---\n',
      'skills/Bad/SKILL.md': '---\nname: Bad\ndescription: Use it.\n---\n',
      'skills/yaml/SKILL.md': '---\nname: [yaml\n---\n',
    },
    t,
  );
  const definition = (name) =>
    readSkillDefinition(path.join(root, 'skills', name), {
      shown: (file) => path.relative(root, file),
    });
  assert.deepEqual(await definition('good'), {
    name: 'good',
    description: 'Use when working on good.',
  });
  await assert.rejects(definition('other'), /the name "good" must be its folder's name, "other"/);
  await assert.rejects(
    definition('bitakit-app-development'),
    /is the name of a skill BitaKit installs itself/,
  );
  await assert.rejects(definition('stamped'), /remove "metadata"/);
  await assert.rejects(definition('quiet'), /Invalid skill skills\/quiet\/SKILL\.md: description:/);
  await assert.rejects(definition('Bad'), /name: A skill name uses lowercase letters/);
  await assert.rejects(definition('yaml'), /Invalid skill skills\/yaml\/SKILL\.md: /);
});

test('bitakit init copies the skills of installed packages and reports each copy', async (t) => {
  const root = await project(
    nextApp({
      'src/app/(app)/[...path]/page.tsx': 'export default function Page() {}\n',
      ...builtPackage('@acme/billing', 'billing', '1.2.0', {
        'acme-billing/SKILL.md': skill('acme-billing'),
      }),
    }),
    t,
  );
  // init writes bitakit.config.ts, which imports discovery.
  await link(root, '@bitakit/discovery', 'packages/discovery');
  await write(root, {
    'package.json': {
      ...JSON.parse(await read(root, 'package.json')),
      dependencies: {
        ...JSON.parse(await read(root, 'package.json')).dependencies,
        '@acme/billing': '1.2.0',
      },
    },
  });
  const first = await bitakit(root, 'init');
  assert.equal(first.code, 0, first.stderr);
  assert.match(
    first.stdout,
    /\+ \.agents\/skills\/acme-billing\/SKILL\.md \(from @acme\/billing\)/,
  );
  assert.match(
    first.stdout,
    /\+ \.claude\/skills\/acme-billing\/SKILL\.md \(from @acme\/billing\)/,
  );
  const edited = `${await read(root, '.claude/skills/acme-billing/SKILL.md')}\nOur note.\n`;
  await write(root, { '.claude/skills/acme-billing/SKILL.md': edited });
  const again = await bitakit(root, 'init', '--update-agent-files');
  assert.equal(again.code, 0, again.stderr);
  assert.match(again.stdout, /- \.agents\/skills\/acme-billing\/SKILL\.md \(up to date\)/);
  assert.match(
    again.stdout,
    /- \.claude\/skills\/acme-billing\/SKILL\.md \(edited locally; kept\. Delete its folder and run again to get @acme\/billing 1\.2\.0\)/,
  );
  assert.equal(await read(root, '.claude/skills/acme-billing/SKILL.md'), edited);
});
