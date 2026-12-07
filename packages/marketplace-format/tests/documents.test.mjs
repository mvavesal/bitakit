import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as format from '@bitakit/marketplace-format';

// The package's own documents (README.md for people, AGENTS.md for agents that use the package)
// name exports, entry points and numbers. They are compared with the package here, and the
// README's examples are run, so a document cannot promise what the code does not do.

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [readme, guide, pointer, manifest] = await Promise.all([
  read('README.md'),
  read('AGENTS.md'),
  read('CLAUDE.md'),
  read('package.json').then(JSON.parse),
]);
const documents = { 'README.md': readme, 'AGENTS.md': guide };
const blocks = (text, lang) =>
  [...text.matchAll(/^```(\w*)\n([\s\S]*?)\n```$/gm)]
    .filter(([, found]) => found === lang)
    .map(([, , body]) => body);
const codeSpans = (text) =>
  [...text.replace(/^```[\s\S]*?^```$/gm, '').matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);

test('the package ships its guide for agents, the pointer to it and the skill texts', () => {
  for (const file of ['dist', 'skill', 'README.md', 'AGENTS.md', 'CLAUDE.md'])
    assert.ok(manifest.files.includes(file), file);
  assert.equal(pointer, '@AGENTS.md\n', 'CLAUDE.md only imports the guide');
  // The consumer guide says whom it is for before anything else.
  assert.match(
    guide,
    /^# @bitakit\/marketplace-format — guide for agents\n\n> For agents building /,
  );
  assert.match(guide, /node_modules\/@bitakit\/marketplace-format/);
  assert.match(guide, /To change the package itself, follow the\s+> repository's own AGENTS\.md/);
  assert.match(readme, /^# @bitakit\/marketplace-format\n/);
});

test('both documents name the entry points the package has', () => {
  const entries = Object.keys(manifest.exports)
    .filter((entry) => entry !== './package.json')
    .map((entry) => `${manifest.name}${entry.slice(1)}`);
  assert.deepEqual(entries, [
    '@bitakit/marketplace-format',
    '@bitakit/marketplace-format/standard',
    '@bitakit/marketplace-format/guide',
  ]);
  for (const [file, text] of Object.entries(documents)) {
    const named = new Set(
      codeSpans(text).filter((span) => span.startsWith('@bitakit/marketplace-format')),
    );
    assert.deepEqual([...named].sort(), [...entries].sort(), file);
  }
});

test('every export a document names exists', async () => {
  const entries = {
    '@bitakit/marketplace-format': format,
    '@bitakit/marketplace-format/standard': await import('@bitakit/marketplace-format/standard'),
    '@bitakit/marketplace-format/guide': await import('@bitakit/marketplace-format/guide'),
  };
  // Field names of the records and results the documents describe, and the schemas' own
  // method; everything else in camelCase is an export.
  const fields = new Set([
    'fullPage',
    'keepToasts',
    'testId',
    'waitFor',
    'onNpm',
    'safeParse',
    'settingsPath',
    'agentsGuide',
  ]);
  let count = 0;
  for (const [file, text] of Object.entries(documents)) {
    for (const span of codeSpans(text)) {
      // `name`, `name(arguments)` or `name[key]`, in camelCase: an export, by its name.
      const name = /^([a-z]+[A-Z][A-Za-z]*)(?:[([].*)?$/.exec(span)?.[1];
      if (!name || fields.has(name)) continue;
      assert.ok(name in format, `${file}: \`${span}\` is not an export`);
      count += 1;
    }
    // Imports in the examples, from the entry each names.
    for (const block of blocks(text, 'ts'))
      for (const [, names, entry] of block.matchAll(/import \{([^}]+)\} from '([^']+)';/g))
        for (const name of names
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)) {
          assert.ok(entries[entry], `${file}: ${entry}`);
          assert.ok(name in entries[entry], `${file}: ${entry} does not export ${name}`);
          count += 1;
        }
  }
  assert.ok(count > 60, `${count} names checked`);
  // The guide entry's exports, as the guide for agents lists them.
  const row = guide
    .split('\n')
    .find((line) => line.includes('`@bitakit/marketplace-format/guide`'));
  assert.deepEqual(
    codeSpans(row).slice(1).sort(),
    Object.keys(entries['@bitakit/marketplace-format/guide']).sort(),
  );
});

test("the numbers of the documents are the standard's", () => {
  const { coverStandard, pictureLimits, pictureSizeNames, pictureSizes, wordLimits } = format;
  const size = ({ width, height }, scale = 1) => `${width * scale} × ${height * scale}`;
  const known = new Set([
    ...pictureSizeNames.flatMap((name) => [size(pictureSizes[name]), size(pictureSizes[name], 2)]),
    size(coverStandard),
    size(coverStandard, coverStandard.scale),
  ]);
  for (const [file, text] of Object.entries(documents))
    for (const [found] of text.matchAll(/\d+ × \d+/g))
      assert.ok(known.has(found), `${file}: ${found}`);
  // README: the table of sizes.
  for (const name of pictureSizeNames) {
    const cells = readme
      .split('\n')
      .find((line) => line.startsWith(`| \`${name}\``))
      .split('|')
      .map((cell) => cell.trim());
    assert.deepEqual(
      cells.slice(2, 4),
      [size(pictureSizes[name]), String(pictureSizes[name].scale)],
      name,
    );
  }
  // AGENTS.md: each size with its window, and the limits in one sentence each.
  for (const name of pictureSizeNames)
    assert.ok(guide.includes(`\`${name}\` ${size(pictureSizes[name])}`), name);
  const flat = guide.replace(/\s+/g, ' ');
  assert.ok(flat.includes(`at most ${pictureLimits.count} pictures on a page`));
  assert.ok(flat.includes(`${pictureLimits.bytes / (1024 * 1024)} MB a file`));
  assert.ok(flat.includes(`${size(coverStandard)} at scale ${coverStandard.scale} (2:1)`));
  assert.ok(
    flat.includes(
      `title up to ${wordLimits.title.max} characters, summary ${wordLimits.summary.min} to ${wordLimits.summary.max}, page text ${wordLimits.text.min} to ${wordLimits.text.max}, up to ${wordLimits.setupSteps} setup steps`,
    ),
  );
  assert.ok(flat.includes(`\`pageStandardVersion\` is ${format.pageStandardVersion}`));
  for (const sort of format.itemSorts) assert.ok(guide.includes(`\`${sort}\``), sort);
  const { provides, configuration } = format.generatedBlocks;
  for (const marker of [provides.begin, provides.end]) assert.ok(guide.includes(marker), marker);
  assert.ok(
    configuration.begin.includes('bitakit-configuration') &&
      guide.includes('`bitakit-configuration`'),
  );
});

/**
 * Runs one example of the README and returns its claims: for every `statement; // value` (the
 * value may go on in comment lines below), the statement's result beside what the comment says.
 */
function run(block, scope) {
  const names = [...block.matchAll(/import \{([^}]+)\} from '[^']+';/g)].flatMap(([, list]) =>
    list
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  );
  const lines = block.replace(/import \{[^}]+\} from '[^']+';\n?/g, '').split('\n');
  const body = [];
  let claims = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const [, statement, same] = /^(\S.*?;)(?: \/\/ (.+))?$/.exec(lines[index]) ?? [];
    let said = same ?? '';
    while (statement && lines[index + 1]?.startsWith('// ')) said += lines[(index += 1)].slice(2);
    if (!statement || !said) {
      body.push(lines[index]);
      continue;
    }
    const declared = /^const (\w+) = /.exec(statement)?.[1];
    const loop = statement.startsWith('for ');
    body.push(declared || loop ? statement : '');
    const subject = declared ?? (loop ? '__logged.join("\\n")' : statement.slice(0, -1));
    body.push(
      `__claims.push([${JSON.stringify(statement)}, ${subject}, ${JSON.stringify(said.trim())}]);`,
    );
    claims += 1;
  }
  const all = { ...scope, __claims: [], __logged: [] };
  all.console = { log: (line) => all.__logged.push(line) };
  for (const name of names) all[name] = format[name];
  new Function(...Object.keys(all), body.join('\n'))(...Object.values(all));
  assert.equal(all.__claims.length, claims);
  return all.__claims;
}

test('the examples of the README run and give what their comments say', () => {
  const listing = {
    format: 'bitakit.listing@1',
    id: 'acme/price-badge',
    version: '0.1.0',
    kind: 'bitakit.plugin',
    product: { id: '*' },
    title: 'Price badge',
    summary: 'Show prices in the currency each person chooses, with a one-click discount.',
    cover: 'cover.png',
    images: ['screenshots/01-overview-laptop.png'],
    artifact: { type: 'npm', name: 'price-badge', version: '0.1.0', integrity: 'sha512-abc=' },
  };
  const examples = blocks(readme, 'ts');
  assert.equal(examples.length, 3);
  let checked = 0;
  for (const example of examples)
    for (const [statement, actual, said] of run(example, { listing, readme: '# Price badge\n' })) {
      // A remark in brackets after the value is for the reader.
      const value = said.replace(/ \([^)]*\)$/, '');
      let expected;
      try {
        expected = new Function(`return (${value});`)();
      } catch {
        // Printed text: the comment shows where it starts.
        assert.equal(typeof actual, 'string', statement);
        assert.ok(actual.startsWith(value.replace(/ ?…$/, '')), `${statement}\n${actual}`);
        checked += 1;
        continue;
      }
      assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, statement);
      checked += 1;
    }
  assert.ok(checked >= 10, `${checked} claims checked`);
});
