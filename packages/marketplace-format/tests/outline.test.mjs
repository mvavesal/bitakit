import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkItemPage,
  fillGeneratedBlocks,
  generatedBlocks,
  howToOutline,
  listingSkeleton,
  pageOutline,
  pageSections,
  providesSchema,
  readPageText,
  sectionsFor,
  wordLimits,
} from '@bitakit/marketplace-format';

const titleOf = (id) => pageSections.find((section) => section.id === id).title;
const headings = (text) => [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
const everything = {
  title: 'Price badge',
  picture: 'screenshots/01-overview-laptop.png',
  caption: 'A price in the chosen currency',
  setup: true,
  settings: true,
  permissions: true,
};

test('the page outline has the sections an item needs, in the order of the outline', () => {
  const smallest = pageOutline({ title: 'Mailer' });
  assert.ok(smallest.startsWith('# Mailer\n\n<!-- '));
  assert.ok(smallest.endsWith('-->\n'), 'one newline at the end');
  assert.deepEqual(headings(smallest), sectionsFor({}).map(titleOf));
  assert.deepEqual(headings(smallest), [
    'What you get',
    'How to use it',
    'Extend it',
    'Good to know',
    'Support',
  ]);
  assert.doesNotMatch(smallest, /!\[/, 'no picture without a file');
  assert.equal(smallest.includes(generatedBlocks.configuration.begin), false);

  const full = pageOutline(everything);
  assert.deepEqual(
    headings(full),
    pageSections.map((section) => section.title),
  );
  assert.ok(full.includes('![A price in the chosen currency](screenshots/01-overview-laptop.png)'));
  assert.ok(
    pageOutline({ title: 'x', picture: 'screenshots/01-a-laptop.png' }).includes(
      '![What the picture shows](screenshots/01-a-laptop.png)',
    ),
  );
  for (const [flag, title] of [
    ['setup', 'Set it up'],
    ['settings', 'Configuration'],
    ['permissions', 'Permissions'],
  ]) {
    assert.ok(headings(pageOutline({ title: 'x', [flag]: true })).includes(title), flag);
    assert.equal(headings(smallest).includes(title), false, flag);
  }
});

test('the outline carries the generated blocks and its notes as comments', () => {
  const full = pageOutline(everything);
  const { provides, configuration } = generatedBlocks;
  assert.ok(full.includes(`## What you get\n\n${provides.begin}\n${provides.end}\n`));
  assert.ok(full.includes(`## Configuration\n\n${configuration.begin}\n${configuration.end}\n`));
  assert.match(full, new RegExp(`${wordLimits.text.min} to ${wordLimits.text.max} characters`));
  // Nothing of the skeleton counts as text, as raw HTML or as a filled section.
  const page = readPageText(full);
  assert.deepEqual(page.html, []);
  assert.deepEqual(page.code, []);
  assert.deepEqual(
    Object.keys(page.sections),
    pageSections.map((section) => section.id),
  );
  for (const [id, text] of Object.entries(page.sections)) assert.equal(text, '', id);
  assert.equal(
    page.length,
    full.replace(/<!--[\s\S]*?-->/g, '').trim().length,
    'only the headings and the picture are counted',
  );
  assert.ok(page.length < wordLimits.text.min);
});

/** A listing that is right in everything but the text. */
const listing = (extra = {}) => ({
  format: 'bitakit.listing@1',
  id: 'acme/price-badge',
  version: '0.1.0',
  kind: 'bitakit.plugin',
  product: { id: '*' },
  title: 'Price badge',
  summary: 'Show prices in the currency each person chooses, with a one-click discount.',
  icon: 'icon.svg',
  cover: 'cover.png',
  images: [
    'screenshots/01-overview-laptop.png',
    'screenshots/02-overview-laptop-dark.png',
    'screenshots/03-overview-phone.png',
  ],
  docs: 'https://example.com/docs/price-badge',
  artifact: { type: 'npm', name: 'price-badge', version: '0.1.0', integrity: 'sha512-abc=' },
  ...extra,
});
const check = (content, extra) =>
  checkItemPage({ sort: 'feature', listing: listing(extra), text: { content } }).findings.map(
    (finding) => finding.name,
  );

test('the bare outline has every heading, and the check still asks for the words under them', () => {
  // A heading alone is no section: the required ones are named until they hold text.
  assert.deepEqual(check(pageOutline({ title: 'Price badge' })), [
    'text-short',
    'text-section-missing:what-you-get',
    'text-section-missing:how-to-use',
  ]);
  assert.deepEqual(
    check(pageOutline(everything), {
      needs: { plugins: [], setup: ['Add `PRICE_API_URL` to the environment.'] },
      permissions: { adds: { prices: ['update'] }, checks: {} },
    }),
    [
      'text-short',
      'text-section-missing:what-you-get',
      'text-section-missing:set-it-up',
      'text-section-missing:how-to-use',
      'permissions-unexplained',
    ],
    "the headings are there; the words are the writer's",
  );
  // An outline with a setup section the listing does not back is quiet about it while it is empty.
  assert.deepEqual(check(pageOutline({ title: 'Price badge', setup: true })), [
    'text-short',
    'text-section-missing:what-you-get',
    'text-section-missing:how-to-use',
  ]);
});

test('an untouched skeleton is not ready, however long its generated tables are', () => {
  // What `marketplace init` leaves: the outline with its tables filled, and no word of the writer.
  const skeleton = (record) =>
    fillGeneratedBlocks(pageOutline({ title: 'Price badge', settings: true }), record).text;
  const small = providesSchema.parse({
    version: 1,
    pluginId: 'price-badge',
    pages: [{ path: '/price-badge' }],
    actions: [{ id: 'price-badge.open', title: 'Open price badge' }],
    settings: [{ key: 'price-badge.currency', default: '"EUR"', scope: 'user' }],
  });
  assert.deepEqual(check(skeleton(small)), ['text-short', 'text-section-missing:how-to-use']);
  // Eight Actions and eight settings make tables longer than the shortest page text: the length
  // alone would pass, and "How to use it" is still a bare heading.
  const many = Array.from({ length: 8 }, (_, index) => `item${index + 1}`);
  const large = providesSchema.parse({
    ...small,
    actions: many.map((name) => ({ id: `price-badge.${name}`, title: `Apply the ${name} rule` })),
    settings: many.map((name) => ({
      key: `price-badge.${name}`,
      default: '"EUR"',
      scope: 'user',
    })),
  });
  assert.ok(readPageText(skeleton(large)).length >= wordLimits.text.min, 'long enough');
  assert.deepEqual(check(skeleton(large)), ['text-section-missing:how-to-use']);
});

test('the outline, filled, passes the check', () => {
  const record = providesSchema.parse({
    version: 1,
    pluginId: 'price-badge',
    pages: [{ path: '/price-badge' }],
    settingsPage: true,
    actions: [{ id: 'price-badge.discount', title: 'Apply 10% discount' }],
    settings: [{ key: 'price-badge.currency', default: '"EUR"', scope: 'user' }],
  });
  const words = {
    'What it does and for whom':
      'Price badge shows a price in the currency each person chooses in Settings. Put it next to a product, a plan or a checkout total; one click applies a discount.',
    'Only what the generated install steps cannot know':
      'Set `PRICE_API_URL` to the address of your price service, for example in `.env.local`.',
    'Two to five steps a person does':
      '1. Open Price badge in the navigation.\n2. Choose Apply 10% discount.\n3. Choose a currency under Settings, Price badge.',
    'One sentence per setting': 'Each person chooses their own currency.',
    'One line per resource': '- `prices`: to change the price when a discount is applied.',
    'The slots, events and Actions other plugins can use':
      '`price-badge.discount` is an Action: bind it to a button of your own.',
    'Limits, where data lives':
      'The price lives in the browser; a reload starts at the list price again.',
    'Where to ask and report problems':
      "Ask in the repository's issues; the documentation has a guide for every task.",
  };
  // Replace each note of the outline with the writer's words, then let the tool fill its tables.
  let text = pageOutline(everything);
  for (const [note, value] of Object.entries(words)) {
    const pattern = new RegExp(`<!-- ${note}[^>]*-->`);
    assert.match(text, pattern, note);
    text = text.replace(pattern, value);
  }
  assert.doesNotMatch(
    text.replace(/<!-- (BEGIN|END):[a-z-]+ -->/g, ''),
    /<!--/,
    'every note has words',
  );
  const filled = fillGeneratedBlocks(text, record);
  assert.equal(filled.changed, true);
  assert.ok(readPageText(filled.text).length >= wordLimits.text.min, 'long enough');
  assert.deepEqual(
    check(filled.text, {
      needs: { plugins: [], setup: ['Add `PRICE_API_URL` to the environment.'] },
      permissions: { adds: { prices: ['update'] }, checks: {} },
    }),
    [],
  );
  const sections = readPageText(filled.text).sections;
  assert.match(sections['what-you-get'], /price-badge\.discount/);
  assert.match(sections.configuration, /price-badge\.currency/);
  assert.equal(fillGeneratedBlocks(filled.text, record).changed, false);
});

test('the how-to outline: the task as title, then four parts', () => {
  const guide = howToOutline("Show a price in the visitor's currency");
  assert.ok(guide.startsWith("# Show a price in the visitor's currency\n\n<!-- "));
  assert.deepEqual(headings(guide), ['Before you start', 'Steps', 'Check the result', 'Next']);
  assert.match(guide, /^1\. $/m, 'the first step is numbered');
  assert.deepEqual(readPageText(guide).html, []);
});

test('a first listing.json holds what a person writes: the title and a summary', () => {
  assert.deepEqual(listingSkeleton({ title: 'Price badge' }), {
    title: 'Price badge',
    summary: '',
  });
  assert.deepEqual(
    listingSkeleton({ title: 'Price badge', summary: 'Show prices in every currency.' }),
    { title: 'Price badge', summary: 'Show prices in every currency.' },
  );
});
