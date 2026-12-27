import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  checkItemPage,
  coverStandard,
  fillGeneratedBlocks,
  findingCatalog,
  generatedBlocks,
  howToOutline,
  itemSortOf,
  itemSorts,
  pageSections,
  pageStandardVersion,
  parsePictureName,
  pictureFileName,
  pictureLimits,
  pictureSets,
  pictureSizeNames,
  pictureSizes,
  planShots,
  providesSchema,
  publishingSkillFiles,
  publishingSkillName,
  readPageText,
  sceneSchema,
  shotIds,
  shotStepSchema,
  shotTargetSchema,
  shotsFileSchema,
  standardShots,
  wordLimits,
} from '@bitakit/marketplace-format';

// The guide's texts are written by hand, the numbers and names in them are not: every size,
// limit, heading, step word, marker, finding and file name they mention is compared here with
// the standard, the check and the schemas. A text that drifts fails with the value it should say.

const files = new Map(publishingSkillFiles);
const written = publishingSkillFiles.filter(([file]) => file !== 'references/checks.md');
const text = (name) => files.get(name === 'SKILL' ? 'SKILL.md' : `references/${name}.md`);
/** Runs of spaces as one and table cells without their padding, so formatting does not matter. */
const flat = (value) =>
  value
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\| ?/g, '|')
    .replace(/-{3,}/g, '---');
/** The cells of the table row that starts with `first`. */
const row = (value, first) => {
  const line = flat(value)
    .split('\n')
    .find((entry) => entry.startsWith(`|${first}|`));
  assert.ok(line, `a table row for ${first}`);
  return line.slice(1, -1).split('|');
};
/** Fenced code blocks as `{ lang, body }`; a longer fence may hold shorter ones. */
const blocks = (value) =>
  [...value.matchAll(/^(`{3,})(\w*)\n([\s\S]*?)\n\1$/gm)].map(([, , lang, body]) => ({
    lang,
    body,
  }));
const withoutBlocks = (value) => value.replace(/^(`{3,})(\w*)\n([\s\S]*?)\n\1$/gm, '');
const codeSpans = (value) => [...value.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
const tick = (value) => `\`${value}\``;
/** A wrapped passage as one line, whatever its indentation. */
const line = (value) => flat(value.replaceAll('\n', ' '));
/** The part of a text under a second-level heading; headings inside code blocks do not count. */
const section = (value, heading) => {
  const lines = value.split('\n');
  let fence;
  let start = -1;
  let end = lines.length;
  for (const [index, line] of lines.entries()) {
    const marks = /^(`{3,})/.exec(line)?.[1];
    if (marks && fence === undefined) fence = marks;
    else if (marks === fence && line === fence) fence = undefined;
    if (fence !== undefined || !line.startsWith('## ')) continue;
    if (start < 0 && line === `## ${heading}`) start = index;
    else if (start >= 0) {
      end = index;
      break;
    }
  }
  assert.ok(start >= 0, `a section "${heading}"`);
  return lines.slice(start, end).join('\n');
};
const size = ({ width, height }, scale = 1) => `${width * scale} × ${height * scale}`;

test('pictures.md: each size with its window and its file at the standard scale', () => {
  const pictures = text('pictures');
  assert.match(pictures, new RegExp(`page standard version ${pageStandardVersion}\\b`));
  for (const name of pictureSizeNames) {
    const [, window, file] = row(section(pictures, 'Sizes'), tick(name));
    assert.equal(window, size(pictureSizes[name]), name);
    assert.ok(
      file.startsWith(size(pictureSizes[name], pictureSizes[name].scale)),
      `${name}: ${file}`,
    );
    assert.equal(file.includes('always scale 1'), pictureSizes[name].scale === 1, name);
  }
  // Every shot is named, and nothing that is no shot is listed with them.
  const listed = /A shot is a size, or a size with `-dark`: ([^.]+)\./.exec(
    flat(pictures).replaceAll('\n', ' '),
  );
  assert.deepEqual(codeSpans(listed[1]), [...shotIds]);
});

test('pictures.md: the limits of pictures and the cover', () => {
  const pictures = text('pictures');
  assert.ok(pictures.includes(`at most ${pictureLimits.count} pictures`));
  assert.ok(pictures.includes(`at most ${pictureLimits.bytes / (1024 * 1024)} MB`));
  const cover = section(pictures, 'Cover and icon');
  assert.ok(cover.includes(`at least ${size(coverStandard)}`));
  assert.ok(
    cover.includes(
      `${size(coverStandard, coverStandard.scale)} (${size(coverStandard)} at scale ${coverStandard.scale})`,
    ),
  );
  assert.equal(coverStandard.width / coverStandard.height, 2);
  assert.match(cover, /\(2:1\)/);
  assert.ok(cover.includes('`marketplace/cover.png`') && cover.includes('`marketplace/icon.svg`'));
  assert.match(cover, /No command makes them/);
  // The overview says the same, in the path and in the steps.
  const skill = text('SKILL');
  assert.ok(skill.includes(`marketplace/cover.png (2:1, at least ${size(coverStandard)})`));
  assert.ok(skill.includes('a square marketplace/icon.svg'));
  for (const source of [pictures, skill])
    assert.ok(source.includes(findingCatalog['icon-missing'].fix.includes('square') && 'square'));
});

test("pictures.md: the set of every sort is the standard's", () => {
  const table = section(text('pictures'), 'The set per sort');
  const list = (shots) => shots.map(tick).join(', ');
  for (const sort of itemSorts) {
    const { scenes, requires } = pictureSets[sort];
    const [, main, further, asks] = row(table, tick(sort));
    if (scenes.length <= 2) assert.equal(main, list(standardShots(sort, 0)), sort);
    else assert.equal(main, 'by position, see below', sort);
    assert.equal(further, list(standardShots(sort, scenes.length)), sort);
    const wanted = [
      requires.pictures && 'pictures',
      requires.phone && 'a phone',
      requires.dark && 'a dark',
    ].filter(Boolean);
    assert.equal(asks, wanted.join(', ') || 'nothing', sort);
  }
  // Error pages, scene by scene.
  const byPosition = ['first scene', 'second', 'third', 'every further one'];
  const sentence = /Error pages show one screen per scene: ([^.]+)\./.exec(
    table.replaceAll('\n', ' '),
  )[1];
  const parts = sentence.split(', ');
  assert.equal(parts.length, pictureSets['error-pages'].scenes.length);
  parts.forEach((part, position) => {
    assert.ok(part.includes(byPosition[position]), part);
    assert.deepEqual(codeSpans(part), [...standardShots('error-pages', position)], part);
  });
});

test('sorts.md: every sort with its name, how it is read and its own pictures', () => {
  const sorts = text('sorts');
  const read = section(sorts, 'How the sort is read');
  for (const sort of itemSorts) {
    const { label } = pictureSets[sort];
    const [, name, how] = row(read, tick(sort));
    assert.equal(name, label, sort);
    // Each slot the row names makes a package this sort.
    for (const slot of codeSpans(how).filter((span) => /^(layout|screen)\./.test(span)))
      assert.equal(itemSortOf({ fills: [slot] }), sort, slot);
    // Its own part names the shots of its set and no other.
    const part = section(sorts, `${label} (${tick(sort)})`);
    const named = new Set(codeSpans(part).filter((span) => shotIds.includes(span)));
    const standard = new Set(
      pictureSets[sort].scenes.flatMap((_, position) => [...standardShots(sort, position)]),
    );
    assert.deepEqual([...named].sort(), [...standard].sort(), sort);
  }
  // The table's order is the order the sort is decided in.
  const order = [...flat(read).matchAll(/^\|`([a-z-]+)`\|/gm)].map((match) => match[1]);
  assert.deepEqual([...order].sort(), [...itemSorts].sort());
  const everything = {
    starter: true,
    fills: ['layout.app', 'layout.auth', 'layout.error'],
    pages: 1,
    themes: 1,
    skills: 1,
  };
  const decided = [];
  for (const sort of order) {
    const item = { ...everything };
    // Take away what makes the earlier sorts, one after the other.
    if (decided.includes('starter')) item.starter = false;
    item.fills = everything.fills.filter(
      (slot) => !decided.includes(itemSortOf({ fills: [slot] })),
    );
    if (decided.includes('feature')) item.pages = 0;
    if (decided.includes('theme')) item.themes = 0;
    if (decided.includes('skill')) item.skills = 0;
    assert.equal(itemSortOf(item), sort, `after ${decided.join(', ') || 'nothing'}`);
    decided.push(sort);
  }
});

test("the word limits are the standard's, wherever a text says them", () => {
  const { title, summary, text: page, setupSteps } = wordLimits;
  const pageText = text('page-text');
  const listing = text('listing');
  assert.ok(pageText.includes(`up to ${title.max} characters`));
  assert.ok(pageText.includes(`one sentence of ${summary.min} to ${summary.max} characters`));
  assert.ok(pageText.includes(`${page.min} to ${page.max} characters`));
  assert.equal(row(listing, tick('title'))[1], `Up to ${title.max} characters`);
  assert.ok(
    row(listing, tick('summary'))[1].includes(`${summary.min} to ${summary.max} characters`),
  );
  assert.ok(row(listing, tick('needs.setup'))[1].startsWith(`Up to ${setupSteps} lines`));
  assert.ok(listing.includes(`More than ${setupSteps} steps`));
  // No other character count hides in the texts.
  for (const [file, content] of written)
    for (const [, number] of content.matchAll(/\b(\d[\d,]*) (?:to \d+ )?characters\b/g))
      assert.ok(
        [title.max, summary.min, page.min, 1900].includes(Number(number.replace(',', ''))),
        `${file}: ${number} characters`,
      );
});

test('page-text.md: the outline has the sections of the standard, in order', () => {
  const pageText = text('page-text');
  const outline = blocks(section(pageText, 'The page outline')).find(
    (block) => block.lang === 'markdown',
  );
  const headings = (value) => [...value.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  assert.deepEqual(
    headings(outline.body),
    pageSections.map((entry) => entry.title),
  );
  assert.ok(
    outline.body.includes(`${generatedBlocks.provides.begin}\n${generatedBlocks.provides.end}`),
  );
  assert.ok(
    outline.body.includes(
      `${generatedBlocks.configuration.begin}\n${generatedBlocks.configuration.end}`,
    ),
  );
  // The table says for each section when it is on the page; the two of every page say "Always".
  for (const entry of pageSections) {
    const [, when] = row(section(pageText, 'The page outline'), tick(`## ${entry.title}`));
    assert.equal(when === 'Always', entry.always, entry.title);
  }
  // The how-to outline is the one the package writes.
  const guide = blocks(section(pageText, 'A how-to guide for the documentation'))[0];
  assert.deepEqual(headings(guide.body), headings(howToOutline('A task')));
});

test('page-text.md: the generated blocks carry the markers of the tools', () => {
  const table = section(text('page-text'), 'Generated tables');
  const rows = { provides: 'What you get', configuration: 'Configuration' };
  for (const [name, { begin, end }] of Object.entries(generatedBlocks)) {
    const [, first, last] = row(table, tick(`## ${rows[name]}`));
    assert.equal(first, tick(begin), name);
    assert.equal(last, tick(end), name);
  }
  // Every marker any text shows is one of them.
  const markers = Object.values(generatedBlocks).flatMap(({ begin, end }) => [begin, end]);
  for (const [file, content] of written)
    for (const [marker] of content.matchAll(/<!-- (?:BEGIN|END):[^>]*-->/g))
      assert.ok(markers.includes(marker), `${file}: ${marker}`);
});

/** The scene list the pictures reference shows. */
const sceneList = () => {
  const json = blocks(section(text('pictures'), 'The scene list: `marketplace/shots.json`')).find(
    (block) => block.lang === 'json',
  );
  return shotsFileSchema.parse(JSON.parse(json.body));
};

test('pictures.md: the scene list is valid and gives the pictures the text names', () => {
  const pictures = text('pictures');
  const { shots, problems } = planShots(sceneList(), { sort: 'feature' });
  assert.deepEqual(problems, []);
  const part = section(pictures, 'The scene list: `marketplace/shots.json`');
  const sentence = /this list gives (\w+) pictures: ([^.]+(?:\.png[^.]*)+)\./.exec(
    part.replaceAll('\n', ' '),
  );
  assert.equal(sentence[1], 'seven');
  assert.deepEqual(
    codeSpans(sentence[2]),
    shots.map((shot) => shot.file.replace('screenshots/', '')),
  );
  // The file names under "File names" are what the first scene list of a feature gives.
  const names = blocks(section(pictures, 'File names'))[0].body.split('\n');
  const skeleton = shotsFileSchema.parse({
    scenes: [
      { name: 'overview', path: '/price-badge' },
      { name: 'settings', path: '/settings/price-badge', shots: ['laptop'] },
    ],
  });
  assert.deepEqual(
    names,
    planShots(skeleton, { sort: 'feature' }).shots.map((shot) => `marketplace/${shot.file}`),
  );
  assert.ok(pictures.includes('`NN-<scene>-<size>[-dark].png`'));
});

test('pictures.md: every scene field, step word and target of the schema, with valid examples', () => {
  const part = section(text('pictures'), 'The scene list: `marketplace/shots.json`');
  for (const field of Object.keys(sceneSchema.shape)) row(part, tick(field));
  const words = shotStepSchema.options.map((option) => Object.keys(option.shape)[0]);
  assert.deepEqual(words, ['click', 'fill', 'press', 'waitFor']);
  for (const word of words) {
    const [, , examples] = row(part, tick(word));
    const steps = codeSpans(examples);
    assert.ok(steps.length >= 1, word);
    for (const step of steps) {
      const parsed = shotStepSchema.safeParse(JSON.parse(step));
      assert.ok(parsed.success, step);
      assert.deepEqual(Object.keys(parsed.data), [word], step);
    }
  }
  // No step word the schema does not know is offered.
  const offered = [...flat(part).matchAll(/^\|`(\w+)`\|[^|]+\|`\{/gm)].map((match) => match[1]);
  assert.deepEqual(offered, words);
  const targets = Object.keys(shotTargetSchema.shape);
  assert.deepEqual(targets, ['role', 'name', 'text', 'label', 'testId', 'exact']);
  for (const target of ['role', 'text', 'label', 'testId']) row(part, tick(target));
  assert.match(part, /`name` belongs to a `role` only/);
  assert.match(part, /`"exact": true`/);
  assert.match(part, /exactly one of/);
});

test('every picture file name in the texts is a standard name', () => {
  let count = 0;
  for (const [file, content] of written)
    for (const [name] of content.matchAll(/\b\d{2}-[a-z0-9-]+\.(?:png|webp|jpg)\b/g)) {
      const parsed = parsePictureName(name);
      assert.ok(parsed, `${file}: ${name}`);
      assert.equal(pictureFileName(parsed), name, `${file}: ${name}`);
      count += 1;
    }
  assert.ok(count > 15);
});

test('every file of marketplace/ the texts name is one the tools read', () => {
  // The names the check's own sentences use, plus the folder of videos the format allows.
  const known = new Set(['marketplace/videos/']);
  for (const info of Object.values(findingCatalog))
    for (const [name] of `${info.about} ${info.fix}`.matchAll(/marketplace\/[\w./-]*[\w/]/g))
      known.add(name);
  assert.deepEqual([...known].sort(), [
    'marketplace/README.md',
    'marketplace/cover.png',
    'marketplace/icon.svg',
    'marketplace/listing.json',
    'marketplace/screenshots/',
    'marketplace/shots.json',
    'marketplace/videos/',
  ]);
  for (const [file, content] of written)
    for (const [name] of content.matchAll(/\bmarketplace\/[\w./-]*[\w/]/g)) {
      if (name.startsWith('marketplace/screenshots/')) continue; // a picture, checked above
      if (name === 'marketplace/mcp') continue; // the MCP address, not a file
      assert.ok(known.has(name), `${file}: ${name}`);
    }
  // The listing reference shows the whole folder.
  const folder = blocks(section(text('listing'), 'The `marketplace/` folder'))[0].body;
  for (const name of known) assert.ok(folder.includes(name.replace('marketplace/', '  ')), name);
});

test('every dashed name in the texts is a finding, a shot, a section, a sort or a known word', () => {
  const findings = new Set(Object.keys(findingCatalog));
  const known = new Set([
    ...findings,
    ...shotIds,
    ...itemSorts,
    ...pageSections.map((entry) => entry.id),
    publishingSkillName,
    // The other skill, the MCP server, the example plugin and its scene names, an HTML attribute.
    'bitakit-app-development',
    'bitakit-marketplace',
    'price-badge',
    'data-testid',
  ]);
  const named = new Set();
  for (const [file, content] of written)
    for (const span of codeSpans(withoutBlocks(content))) {
      if (!/^[a-z]+(?:-[a-z]+)+(?::[a-z-]+)?$/.test(span)) continue;
      assert.ok(known.has(span), `${file}: \`${span}\` is not a name the tools know`);
      if (findings.has(span)) named.add(span);
    }
  // The hand-written texts explain the findings an agent meets most; checks.md has them all.
  assert.ok(named.size >= 12, `${named.size} findings are named`);
  for (const name of [
    'text-is-package-readme',
    'text-repeats-install',
    'text-picture-not-listed',
    'text-raw-html',
    'text-section-missing:set-it-up',
    'setup-undeclared',
    'summary-default',
    'not-on-npm',
  ])
    assert.ok(named.has(name), name);
});

/** The listing a hand-in would carry for the texts' example plugin. */
const exampleListing = () => {
  const typed = JSON.parse(blocks(section(text('listing'), 'What a person writes'))[0].body);
  return {
    typed,
    listing: {
      format: 'bitakit.listing@1',
      id: 'acme/price-badge',
      version: '0.1.0',
      kind: 'bitakit.plugin',
      product: { id: '*' },
      ...typed,
      needs: { plugins: [], ...typed.needs },
      icon: 'icon.svg',
      cover: 'cover.png',
      images: planShots(sceneList(), { sort: 'feature' }).shots.map((shot) => shot.file),
      readme: 'README.md',
      artifact: { type: 'npm', name: 'price-badge', version: '0.1.0', integrity: 'sha512-abc=' },
    },
  };
};

test('listing.md: the example holds only what a person writes, and it meets the standard', () => {
  const { typed, listing } = exampleListing();
  assert.deepEqual(Object.keys(typed), ['title', 'summary', 'docs', 'needs']);
  assert.deepEqual(Object.keys(typed.needs), ['setup']);
  assert.ok(typed.needs.setup.length >= 1 && typed.needs.setup.length <= wordLimits.setupSteps);
  assert.deepEqual(checkItemPage({ sort: 'feature', listing }).findings, []);
  // The table has a row for each of them, and one for each fact that is read.
  const listingText = text('listing');
  for (const field of ['title', 'summary', 'docs', 'needs.setup']) row(listingText, tick(field));
  const read = section(listingText, 'What is read for you');
  for (const field of [
    'id',
    'version',
    'artifact',
    'kind',
    'format',
    'product',
    'needs.plugins',
    'permissions',
    'contains',
    'icon',
    'cover',
    'images',
    'videos',
    'readme',
  ])
    assert.ok(codeSpans(read).includes(field), field);
});

test('page-text.md: the summaries are good and bad for the reason the text gives', () => {
  const part = section(text('page-text'), 'The title and the summary');
  const summaryFindings = (summary) =>
    checkItemPage({
      sort: 'feature',
      listing: { ...exampleListing().listing, summary },
    }).findings.map((finding) => finding.name);
  const good = [...part.matchAll(/^- Good: "(.+)"$/gm)].map((match) => match[1]);
  assert.equal(good.length, 1);
  assert.deepEqual(summaryFindings(good[0]), []);
  assert.equal(good[0], exampleListing().typed.summary, 'the listing example uses the good one');
  const bad = [...part.matchAll(/^- Bad \(`([a-z-]+)`\): "(.+)"$/gm)];
  assert.deepEqual(
    bad.map((match) => match[1]),
    ['summary-default', 'summary-short', 'summary-long'],
  );
  for (const [, name, summary] of bad) assert.deepEqual(summaryFindings(summary), [name], summary);
  // The empty one passes the lengths, as the text says, which is why it needs saying.
  const empty = /A summary such as "([^"]+)" passes the lengths/.exec(
    part.replaceAll('\n', ' '),
  )[1];
  assert.deepEqual(summaryFindings(empty), []);
});

test('page-text.md: the finished page meets the standard and shows what the tools write', () => {
  const pageText = text('page-text');
  const page = blocks(section(pageText, 'A finished page')).find(
    (block) => block.lang === 'markdown',
  ).body;
  const { listing } = exampleListing();
  const result = checkItemPage({ sort: 'feature', listing, text: { content: page } });
  assert.deepEqual(result.findings, []);
  assert.equal(result.ready, true);
  const read = readPageText(page);
  assert.ok(
    read.length >= wordLimits.text.min && read.length <= wordLimits.text.max,
    `${read.length} characters`,
  );
  assert.ok(read.images.length >= 2, 'it shows pictures');
  for (const image of read.images) assert.ok(listing.images.includes(image), image);
  // Its tables are the ones the tools generate from the package's record.
  const record = providesSchema.parse({
    version: 1,
    pluginId: 'price-badge',
    pages: [{ path: '/price-badge' }],
    settingsPage: true,
    actions: [
      { id: 'price-badge.discount', title: 'Apply 10% discount' },
      { id: 'price-badge.open', title: 'Price badge' },
      { id: 'price-badge.reset', title: 'Reset price' },
    ],
    services: [{ id: 'price-badge.price' }],
    settings: [{ key: 'price-badge.currency', default: '"EUR"', scope: 'user', control: 'select' }],
    events: [{ id: 'price-badge.changed' }],
  });
  assert.equal(flat(fillGeneratedBlocks(page, record).text), flat(page));
  // It starts with the intro the text calls good, and the setup step of the listing has its section.
  const intro = /^- Good: "([\s\S]+?)"$/m.exec(section(pageText, 'The intro'))[1];
  assert.ok(flat(page).replaceAll('\n', ' ').includes(flat(intro).replace(/\n ?/g, ' ')));
  assert.ok(listing.needs.setup.length === 1 && read.sections['set-it-up']);
  // A page with a setup section and no step in the listing would not pass.
  const { needs: _needs, ...without } = listing;
  assert.deepEqual(
    checkItemPage({ sort: 'feature', listing: without, text: { content: page } }).findings.map(
      (finding) => finding.name,
    ),
    ['setup-undeclared'],
  );
});

test('page-text.md: a bare heading, the pictures of a text and the tables, as the check has them', () => {
  const pageText = text('page-text');
  const { listing } = exampleListing();
  const findings = (content) =>
    checkItemPage({ sort: 'feature', listing, text: { content } }).findings.map(
      (finding) => finding.name,
    );
  // The outline as the text shows it: its headings alone are not the sections the check asks for.
  const outline = blocks(section(pageText, 'The page outline')).find(
    (block) => block.lang === 'markdown',
  ).body;
  for (const name of [
    'text-section-missing:what-you-get',
    'text-section-missing:set-it-up',
    'text-section-missing:how-to-use',
  ])
    assert.ok(findings(outline).includes(name), name);
  const outlineRules = line(section(pageText, 'The page outline'));
  assert.ok(
    outlineRules.includes(
      'each needs text of its own: a heading with nothing under it but a note or an empty generated block counts as missing (`text-section-missing:how-to-use`)',
    ),
  );
  // A text shows the cover and the listing's pictures, inline or by reference; not the icon.
  const page = blocks(section(pageText, 'A finished page')).find(
    (block) => block.lang === 'markdown',
  ).body;
  const shows = (picture) => findings(`${page}\n\n${picture}\n`);
  assert.deepEqual(shows(`![The cover](${listing.cover})`), []);
  assert.deepEqual(shows(`![Again][shot]\n\n[shot]: ${listing.images[0]}`), []);
  assert.deepEqual(shows(`![The icon](${listing.icon})`), ['text-picture-not-listed']);
  assert.deepEqual(shows('![A diagram][d]\n\n[d]: docs/diagram.png'), ['text-picture-not-listed']);
  const rules = line(section(pageText, 'Rules'));
  assert.ok(
    rules.includes(
      'Only the pictures of `marketplace/screenshots/`, written as `screenshots/<file>`, and the cover.',
    ),
  );
  assert.match(rules, /also not the icon/);
  assert.doesNotMatch(rules, /the cover and the icon/);
  assert.match(
    rules,
    /A picture written by reference \(`!\[alt\]\[name\]`\) counts like an inline one/,
  );
  // Tables are not made from a source that is not written as literals: the tip and both ways out.
  const tables = line(section(pageText, 'Generated tables'));
  assert.match(
    tables,
    /leaves the tables as they are and names the file in the tip `tables-not-refreshed`/,
  );
  assert.match(
    tables,
    /Write the declaration as a literal, or take the markers out and keep the tables by hand/,
  );
  const noMarkers = page.replace(/<!-- (?:BEGIN|END):[a-z-]+ -->\n/g, '');
  const tip = (content) =>
    checkItemPage({
      sort: 'feature',
      listing,
      text: { content },
      unresolved: ['src/settings.ts'],
    }).findings.map((finding) => finding.name);
  assert.deepEqual(tip(page), ['tables-not-refreshed']);
  assert.deepEqual(tip(noMarkers), [], 'tables kept by hand have nothing to refresh');
  assert.equal(findingCatalog['tables-not-refreshed'].level, 'tip');
});

test('the texts say of a dry run, of the reviewer and of the server only what holds today', async () => {
  // updating.md: a dry run never asks the marketplace, so it cannot say whether a page or
  // nothing would be handed in; the real command answers `change`.
  const changed = line(section(text('updating'), 'A changed page, without a new version'));
  assert.doesNotMatch(changed, /--dry-run` shows which/);
  assert.match(changed, /with `--json` it answers `change` as `page` or `none`/);
  assert.match(changed, /A dry run never asks the marketplace, so it lists every file/);
  // listing.md: the scene list is a tool file and is never among the files without a role.
  const folder = line(section(text('listing'), 'The `marketplace/` folder'));
  assert.match(folder, /It is never listed as a file without a role; keep it\./);
  assert.doesNotMatch(folder, /may name it/);
  // SKILL.md: nothing shows the findings to a reviewer today.
  const good = section(text('SKILL'), 'Good to know');
  assert.match(
    good,
    /A draft is accepted whatever the check says\. The findings are the bar of a good page\./,
  );
  for (const [file, content] of written)
    assert.doesNotMatch(content, /reviewer (?:sees|will see)/, file);
  // The README: a marketplace's server has no page check and no guide tool (mcp.md says so), so
  // the package's own page promises neither.
  assert.match(text('mcp'), /The server also has no page check/);
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const [, uses] = row(readme, "A marketplace's server");
  assert.equal(uses, 'Can apply the same check and serve the guide by topic, for example over MCP');
});

test('the stop rules stand before the path and name each thing an agent must not do', () => {
  const skill = text('SKILL');
  assert.ok(skill.indexOf('\n## Stop rules\n') < skill.indexOf('\n## The path\n'));
  const rules = section(skill, 'Stop rules');
  assert.match(rules, /Unless the user says so in this conversation/);
  const never = [...rules.matchAll(/^- \*\*Never ([^*]+)\*\*/gm)].map((match) => match[1]);
  assert.equal(never.length, 4);
  assert.match(never[0], /`npm publish`/);
  assert.match(never[1], /`npx bitakit login`/);
  assert.match(never[2], /`npx bitakit publish --submit`/);
  assert.match(never[3], /key into a file or a command line/);
  assert.match(rules, /ready report/);
  // In the path, everything after the stop line is the person's.
  const path = blocks(section(skill, 'The path'))[0].body.split('\n');
  const stop = path.findIndex((line) => line.startsWith('# --- stop here'));
  assert.ok(stop > 0);
  const commands = (lines) =>
    lines.filter((line) => !line.startsWith('#')).map((line) => line.split('#')[0].trim());
  for (const command of commands(path.slice(0, stop))) {
    assert.doesNotMatch(command, /npm publish|bitakit login|--submit/, command);
    if (/bitakit publish/.test(command)) assert.match(command, /--dry-run/, command);
  }
  assert.deepEqual(commands(path.slice(stop)), [
    'npx bitakit publish',
    'npx bitakit publish --submit',
    'npx bitakit marketplace status',
  ]);
  // The ready report gives the person's commands in order.
  const report = blocks(section(text('human-steps'), 'The ready report'))[0].body;
  const steps = [...report.matchAll(/^\d\. (.+?) {2,}/gm)].map((match) => match[1]);
  assert.deepEqual(steps, [
    'npm publish',
    'npx bitakit login',
    'npx bitakit publish',
    'npx bitakit publish --submit',
  ]);
  assert.ok(report.includes(size(coverStandard, coverStandard.scale)));
  assert.match(report, new RegExp(`page standard ${pageStandardVersion}\\b`));
});

test('no text sends a reader to a command that does not exist', () => {
  for (const [file, content] of publishingSkillFiles) {
    assert.doesNotMatch(
      content,
      /marketplace\s+(?:cover|icon)\b/i,
      `${file}: there is no cover or icon command`,
    );
    assert.doesNotMatch(content, /marketplace\s+verify\b/i, file);
    assert.doesNotMatch(content, /--ci\b|publish --all\b/, file);
  }
});

test('mcp.md: the address, the config and only the tools the server has today', () => {
  const mcp = text('mcp');
  assert.ok(mcp.includes('`https://marketplace.bitakit.app/mcp`'));
  const config = JSON.parse(blocks(section(mcp, "The project's MCP config"))[0].body);
  assert.deepEqual(config, {
    mcpServers: {
      'bitakit-marketplace': {
        type: 'http',
        url: 'https://marketplace.bitakit.app/mcp',
        headers: { Authorization: 'Bearer ${BITAKIT_MARKETPLACE_TOKEN:-}' },
      },
    },
  });
  const tools = [
    'catalog_search',
    'catalog_items',
    'catalog_item',
    'catalog_install',
    'catalog_plan',
    'catalog_products',
    'publish_overview',
    'publish_items_get',
    'publish_submission',
    'publish_submit',
    'publish_discard',
  ];
  for (const tool of tools) row(mcp, tick(tool));
  for (const [file, content] of written)
    for (const [name] of content.matchAll(/\b(?:catalog|publish)_[a-z_]+\b/g))
      assert.ok(tools.includes(name), `${file}: ${name} is not a tool of the server`);
  // The two tools that change something wait for the user's word.
  for (const tool of ['publish_submit', 'publish_discard'])
    assert.match(row(mcp, tick(tool))[1], /Only when the user asked/, tool);
  assert.match(text('SKILL'), /`catalog_search`/, 'search before building');
});

test('a key is only ever a variable name', () => {
  for (const [file, content] of publishingSkillFiles) {
    // No key, no token-looking value, no Authorization header with one.
    assert.doesNotMatch(content, /Bearer (?!\$\{BITAKIT_MARKETPLACE_TOKEN:-\})\S/, file);
    assert.doesNotMatch(
      content,
      /BITAKIT_MARKETPLACE_TOKEN\s*[=:]\s*(?!\$\{\{ secrets\.)[\w-]{8,}/,
      file,
    );
    assert.doesNotMatch(
      content,
      /\b[A-Za-z0-9_-]{32,}\b/,
      `${file}: nothing that looks like a secret`,
    );
  }
  const ci = text('ci');
  assert.ok(ci.includes('BITAKIT_MARKETPLACE_TOKEN: ${{ secrets.BITAKIT_MARKETPLACE_TOKEN }}'));
  assert.match(ci, /^Set this up only when the user asks for it\./m);
});

test('the texts name the marketplace and nothing behind it', () => {
  const hosts = new Set(['marketplace.bitakit.app', 'example.com', 'localhost:3000']);
  for (const [file, content] of publishingSkillFiles) {
    for (const [, host] of content.matchAll(/https?:\/\/([^/\s`"')]+)/g))
      assert.ok(hosts.has(host), `${file}: ${host}`);
    // No repository, host, database or route of the marketplace's own website.
    assert.doesNotMatch(content, /github\.com|gitlab\.com/i, file);
    assert.doesNotMatch(content, /\b(?:seed(?:s|ed)?|neon|vercel|supabase|postgres|rpc)\b/i, file);
    assert.doesNotMatch(content, /\/api\//, file);
    assert.doesNotMatch(
      content,
      /\b(?:site|layouts|looks|plugins)(?:'s)? repositor(?:y|ies)\b/i,
      file,
    );
    assert.doesNotMatch(content, /\bmarketplace(?:'s)? (?:site|source|sources|code)\b/i, file);
  }
});

test('examples use the made-up plugin, and the generator is started for it', () => {
  const skill = text('SKILL');
  assert.match(skill, /^npm create @bitakit\/app@latest price-badge -- --plugin\b/m);
  for (const [file, content] of written)
    for (const [, name] of content.matchAll(/npm create @bitakit\/app@latest (\S+)/g))
      assert.equal(name, 'price-badge', file);
});
