import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checksGuide,
  findingCatalog,
  guideTopicNames,
  guideTopics,
  publishingSkillFiles,
  publishingSkillName,
} from '@bitakit/marketplace-format';
import * as guide from '@bitakit/marketplace-format/guide';

const files = new Map(publishingSkillFiles);
/** The references the skill is made of; `checks` is generated from the page check's catalog. */
const references = [
  'checks',
  'ci',
  'human-steps',
  'listing',
  'mcp',
  'page-text',
  'pictures',
  'sorts',
  'updating',
];

test('the guide entry exports what the root does', () => {
  assert.equal(guide.publishingSkillFiles, publishingSkillFiles);
  assert.equal(guide.guideTopics, guideTopics);
  assert.equal(guide.publishingSkillName, publishingSkillName);
  assert.equal(publishingSkillName, 'bitakit-plugin-publishing');
});

test('the skill is SKILL.md and its references, the check list included', () => {
  assert.deepEqual(
    publishingSkillFiles.map(([file]) => file),
    ['SKILL.md', ...references.map((name) => `references/${name}.md`)],
    'sorted by path, as an installed copy is read',
  );
  assert.ok(Object.isFrozen(publishingSkillFiles));
  for (const [file, content] of publishingSkillFiles) {
    // The installer writes skill files as LF text, so the skill holds Markdown only.
    assert.match(file, /\.md$/, file);
    assert.doesNotMatch(content, /\r/, file);
    assert.ok(content.endsWith('\n') && !content.endsWith('\n\n'), `${file} ends with one newline`);
    assert.match(
      content.replace(/^---\n[\s\S]*?\n---\n+/, ''),
      /^# \S/,
      `${file} starts with its title`,
    );
  }
});

test('the embedded texts are the files of skill/; checks.md has no file of its own', async () => {
  const root = fileURLToPath(new URL('../skill', import.meta.url));
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const onDisk = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .sort();
  assert.deepEqual(
    onDisk,
    publishingSkillFiles.map(([file]) => file).filter((file) => file !== 'references/checks.md'),
    'skill/ holds exactly the hand-written files; run "npm run build" after changing one',
  );
  for (const file of onDisk)
    assert.equal(
      files.get(file),
      await readFile(path.join(root, file), 'utf8'),
      `${file} is embedded as written; run "npm run build" after changing it`,
    );
});

test('SKILL.md has the frontmatter an agent loads it by, and nothing the installer owns', () => {
  const text = files.get('SKILL.md');
  const head = /^---\nname: (.+)\ndescription: (.+)\n---\n\n# /.exec(text);
  assert.ok(head, 'name and a one-line description, then the title');
  assert.equal(head[1], publishingSkillName);
  const description = head[2];
  assert.ok(description.length <= 1024, 'the Agent Skills limit');
  assert.doesNotMatch(description, /: /, 'a plain YAML value: no colon followed by a space');
  assert.doesNotMatch(description, /^["'[{>|*&!%@`]/, 'a plain YAML value');
  // What makes an agent load it: building for the marketplace, its page, pictures, texts, hand-in.
  for (const word of ['plugin', 'marketplace', 'page', 'pictures', 'texts', 'hand', 'publish'])
    assert.ok(description.toLowerCase().includes(word), word);
  assert.doesNotMatch(text, /^metadata:/m, 'the installer owns the frontmatter metadata map');
});

test('SKILL.md links every reference, and every link of the texts leads somewhere', () => {
  const slug = (heading) =>
    heading
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, '')
      .trim()
      .replaceAll(' ', '-');
  const anchors = (file) =>
    [...files.get(file).matchAll(/^#{1,6} (.+)$/gm)].map((match) => slug(match[1]));
  const linked = new Set();
  for (const [file, content] of publishingSkillFiles) {
    const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
    for (const [, target] of content.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|screenshots\/|\.\/screenshots\/)/.test(target)) continue;
      const [name, anchor] = target.split('#');
      const resolved = name ? `${folder}${name}` : file;
      assert.ok(files.has(resolved), `${file} links ${target}`);
      if (anchor) assert.ok(anchors(resolved).includes(anchor), `${file} links ${target}`);
      if (file === 'SKILL.md') linked.add(resolved);
    }
  }
  assert.deepEqual(
    [...linked].sort(),
    references.map((name) => `references/${name}.md`),
    'the skill names each of its references',
  );
});

test('the guide by topic: the overview and one topic per reference, without frontmatter', () => {
  assert.deepEqual(guideTopicNames, ['overview', ...references]);
  assert.deepEqual(Object.keys(guideTopics).sort(), [...guideTopicNames].sort());
  assert.equal(guideTopics.overview.title, 'Publish a BitaKit plugin on the marketplace');
  assert.ok(
    guideTopics.overview.text.startsWith('# Publish a BitaKit plugin on the marketplace\n'),
  );
  assert.doesNotMatch(guideTopics.overview.text, /^---$/m);
  for (const name of references) {
    const topic = guideTopics[name];
    assert.equal(topic.text, files.get(`references/${name}.md`), name);
    assert.equal(topic.text.split('\n')[0], `# ${topic.title}`, name);
    assert.ok(topic.title.length > 10, name);
  }
});

test('checks.md is made from the catalog: every finding once, with its meaning and fix', () => {
  const text = files.get('references/checks.md');
  assert.equal(text, checksGuide());
  const rows = [...text.matchAll(/^\| `([^`]+)` \| (.+) \| (.+) \|$/gm)].map(
    ([, name, about, fix]) => ({ name, about, fix }),
  );
  assert.deepEqual(rows.map((row) => row.name).sort(), Object.keys(findingCatalog).sort());
  for (const row of rows) {
    assert.equal(row.about, findingCatalog[row.name].about, row.name);
    assert.equal(row.fix, findingCatalog[row.name].fix, row.name);
  }
  // Grouped by level, the blocking ones first.
  const levelOf = (heading) =>
    ({ Errors: 'error', Standard: 'standard', Tips: 'tip', Notes: 'note' })[heading.split(':')[0]];
  const sections = text.split(/^## /m).slice(1);
  assert.deepEqual(
    sections.map((section) => levelOf(section.split('\n')[0])),
    ['error', 'standard', 'tip', 'note'],
  );
  for (const section of sections) {
    const level = levelOf(section.split('\n')[0]);
    for (const [, name] of section.matchAll(/^\| `([^`]+)` \|/gm))
      assert.equal(findingCatalog[name].level, level, name);
  }
  // It says how to run the check and what the answer looks like.
  assert.match(text, /npx bitakit marketplace check/);
  assert.match(text, /\{ ready, findings: \[\{ name, level, message, fix, files \}\] \}/);
});
