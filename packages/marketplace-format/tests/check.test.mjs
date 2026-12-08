import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkItemPage,
  coverStandard,
  findingCatalog,
  generatedBlocks,
  itemSorts,
  parsePictureName,
  pictureFileName,
  pictureLimits,
  pictureSizes,
  sectionsFor,
  wordLimits,
} from '@bitakit/marketplace-format';

const picture = (index, scene, size, dark = false) =>
  `screenshots/${pictureFileName({ index, scene, size, dark })}`;
const images = [
  picture(1, 'overview', 'laptop'),
  picture(2, 'overview', 'laptop', true),
  picture(3, 'overview', 'tablet'),
  picture(4, 'overview', 'phone'),
  picture(5, 'settings', 'laptop'),
];
/** The pixels and bytes of a standard picture at scale 2 (`large` at 1), by its name. */
const measured = (file, bytes = 180_000) => {
  const { size } = parsePictureName(file);
  const { width, height, scale } = pictureSizes[size];
  return { width: width * scale, height: height * scale, bytes };
};
const paragraph =
  'Price badge shows a price in the currency each person chooses in Settings. Put it next to a product, a plan or a checkout total.';
/** A page text with the given sections; long enough for the standard. It shows no picture. */
const pageText = (sections = ['What you get', 'How to use it'], extra = '') =>
  [
    '# Price badge',
    '',
    paragraph,
    '',
    ...sections.flatMap((title) => [`## ${title}`, '', `${title}: ${paragraph} `.repeat(3), '']),
    extra,
  ].join('\n');

/** The generated block of "What you get" as the outline writes it: its two markers, no table. */
const emptyBlock = `${generatedBlocks.provides.begin}\n${generatedBlocks.provides.end}`;

/** A page that meets the standard: the listing as handed in, measured files, text, package. */
const complete = () => ({
  sort: 'feature',
  listing: {
    format: 'bitakit.listing@1',
    id: 'acme/price-badge',
    version: '0.1.0',
    kind: 'bitakit.plugin',
    product: { id: '*' },
    title: 'Price badge',
    summary: 'Show prices in the currency each person chooses, with a one-click discount.',
    icon: 'icon.svg',
    cover: 'cover.png',
    images: [...images],
    readme: 'README.md',
    docs: 'https://example.com/docs/price-badge',
    artifact: { type: 'npm', name: 'price-badge', version: '0.1.0', integrity: 'sha512-abc=' },
  },
  files: {
    'icon.svg': { width: 64, height: 64, bytes: 900 },
    'cover.png': {
      width: coverStandard.width * coverStandard.scale,
      height: coverStandard.height * coverStandard.scale,
      bytes: 240_000,
    },
    ...Object.fromEntries(images.map((file) => [file, measured(file)])),
  },
  text: { content: pageText() },
  package: {
    name: 'price-badge',
    plugin: true,
    agentsGuide: true,
    keywords: ['prices', 'currency'],
    repository: true,
  },
  onNpm: true,
});
const withListing = (change) => {
  const input = complete();
  change(input.listing, input);
  return input;
};
const names = (result) => result.findings.map((finding) => finding.name);
const finding = (result, name) => result.findings.find((entry) => entry.name === name);

test('a complete page is ready and has no finding', () => {
  assert.deepEqual(checkItemPage(complete()), {
    standard: 1,
    sort: 'feature',
    ready: true,
    findings: [],
  });
});

/** One input per finding of the catalog: the complete page with the one thing wrong. */
const cases = {
  'listing-invalid': withListing((listing) => {
    listing.id = 'Price Badge';
  }),
  'version-differs': withListing((listing) => {
    listing.artifact.version = '0.2.0';
  }),
  'not-a-plugin': withListing((_, input) => {
    input.package.plugin = false;
  }),
  'icon-missing': withListing((listing) => {
    delete listing.icon;
  }),
  'icon-not-square': withListing((_, input) => {
    input.files['icon.svg'] = { width: 64, height: 48 };
  }),
  'cover-missing': withListing((listing) => {
    delete listing.cover;
  }),
  'cover-ratio': withListing((_, input) => {
    input.files['cover.png'] = { width: 1600, height: 900 };
  }),
  'cover-small': withListing((_, input) => {
    input.files['cover.png'] = { width: 1000, height: 500 };
  }),
  'pictures-missing': withListing((listing) => {
    listing.images = [];
  }),
  'pictures-no-phone': withListing((listing) => {
    listing.images = images.filter((file) => parsePictureName(file).size !== 'phone');
  }),
  'pictures-no-dark': withListing((listing) => {
    listing.images = images.filter((file) => !parsePictureName(file).dark);
  }),
  'picture-size-unknown': withListing((_, input) => {
    input.files[images[0]] = { width: 1280, height: 800, bytes: 90_000 };
  }),
  'picture-heavy': withListing((_, input) => {
    input.files[images[0]] = measured(images[0], pictureLimits.bytes + 1);
  }),
  'pictures-too-many': withListing((listing) => {
    listing.images = [
      ...images,
      ...Array.from({ length: pictureLimits.count - images.length + 1 }, (_, index) =>
        picture(images.length + index + 1, 'more', 'laptop'),
      ),
    ];
  }),
  'summary-default': withListing((listing) => {
    listing.summary = 'Price badge plugin for BitaKit apps.';
  }),
  'summary-short': withListing((listing) => {
    listing.summary = 'A price badge.';
  }),
  'summary-long': withListing((listing) => {
    listing.summary = `${'Show prices in every currency. '.repeat(4)}And more.`;
  }),
  'title-long': withListing((listing) => {
    listing.title = 'Price badge for every currency!';
  }),
  'text-is-package-readme': withListing((_, input) => {
    input.text = { content: pageText(), packageReadme: true };
  }),
  'text-short': withListing((_, input) => {
    input.text = {
      content: '# Price badge\n\n## What you get\n\nA badge.\n\n## How to use it\n\nOpen it.\n',
    };
  }),
  'text-long': withListing((_, input) => {
    input.text = { content: pageText(undefined, 'More words. '.repeat(600)) };
  }),
  'text-section-missing:what-you-get': withListing((_, input) => {
    input.text = { content: pageText(['How to use it', 'Good to know', 'Support']) };
  }),
  'text-section-missing:set-it-up': withListing((listing) => {
    listing.needs = { plugins: [], setup: ['Add `PRICE_API_URL` to the environment.'] };
  }),
  'text-section-missing:how-to-use': withListing((_, input) => {
    input.text = { content: pageText(['What you get', 'Good to know', 'Support']) };
  }),
  'text-picture-not-listed': withListing((_, input) => {
    input.text = { content: pageText(undefined, '![A diagram](docs/diagram.png)') };
  }),
  'text-link-relative': withListing((_, input) => {
    input.text = {
      content: pageText(
        undefined,
        'See [the guide](docs/guide.md), [the handbook](https://example.com/docs) and [below](#support).',
      ),
    };
  }),
  'text-raw-html': withListing((_, input) => {
    input.text = { content: pageText(undefined, '<p align="center">Centered</p>') };
  }),
  'text-repeats-install': withListing((_, input) => {
    input.text = { content: pageText(undefined, '```sh\nnpm install price-badge\n```') };
  }),
  'permissions-unexplained': withListing((listing) => {
    listing.permissions = { adds: { prices: ['update'] }, checks: {} };
  }),
  'setup-undeclared': withListing((_, input) => {
    input.text = { content: pageText(['What you get', 'Set it up', 'How to use it']) };
  }),
  'tables-not-refreshed': withListing((_, input) => {
    input.text = { content: pageText(undefined, emptyBlock) };
    input.unresolved = ['src/settings.ts'];
  }),
  'agents-guide-not-shipped': withListing((_, input) => {
    input.package.agentsGuide = false;
  }),
  'keywords-missing': withListing((_, input) => {
    input.package.keywords = [];
  }),
  'repository-missing': withListing((_, input) => {
    input.package.repository = false;
  }),
  'docs-missing': withListing((listing) => {
    delete listing.docs;
  }),
  'not-on-npm': withListing((_, input) => {
    input.onNpm = false;
  }),
};

test('every finding of the catalog can be produced, alone, with its level and fix', () => {
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(findingCatalog).sort());
  for (const [name, input] of Object.entries(cases)) {
    const result = checkItemPage(input);
    assert.deepEqual(names(result), [name], name);
    const [found] = result.findings;
    const { level, fix } = findingCatalog[name];
    assert.equal(found.level, level, name);
    assert.equal(found.fix, fix, name);
    assert.ok(found.message.length > 10, name);
    assert.equal(result.ready, level === 'tip' || level === 'note', `${name} (${level})`);
  }
});

test('the catalog: stable names, four levels, a sentence and a fix each', () => {
  const levels = new Set();
  for (const [name, info] of Object.entries(findingCatalog)) {
    assert.match(name, /^[a-z]+(?:-[a-z]+)+(?::[a-z]+(?:-[a-z]+)*)?$/, name);
    assert.match(info.about, /^\S.+\.$/, name);
    assert.match(info.fix, /^[A-Z].+\.$/, name);
    assert.doesNotMatch(`${info.about} ${info.fix}`, /\n/, name);
    levels.add(info.level);
  }
  assert.deepEqual([...levels].sort(), ['error', 'note', 'standard', 'tip']);
  assert.equal(findingCatalog['not-on-npm'].level, 'note');
  // No fix sends a reader to a command that does not exist.
  for (const [name, info] of Object.entries(findingCatalog))
    assert.doesNotMatch(`${info.about} ${info.fix}`, /marketplace (cover|icon)\b/, name);
  // The numbers in the catalog's sentences are the standard's.
  assert.match(findingCatalog['cover-missing'].fix, /2560 × 1280 \(1280 × 640 at scale 2\)/);
  assert.match(findingCatalog['picture-heavy'].about, /2\.0 MB/);
  assert.match(findingCatalog['pictures-too-many'].about, new RegExp(` ${pictureLimits.count} `));
  assert.match(findingCatalog['summary-default'].fix, /40 to 120 characters/);
  assert.match(findingCatalog['text-short'].about, new RegExp(` ${wordLimits.text.min} `));
  assert.match(findingCatalog['text-long'].about, new RegExp(` ${wordLimits.text.max} `));
  assert.match(findingCatalog['title-long'].about, new RegExp(` ${wordLimits.title.max} `));
  assert.match(findingCatalog['setup-undeclared'].fix, /up to 6 lines/);
  // A fix names the one place that always works: a typed listing field wins over package.json,
  // so a changed package.json would leave these two findings standing.
  for (const name of ['summary-default', 'title-long']) {
    assert.match(findingCatalog[name].fix, /in marketplace\/listing\.json\.$/, name);
    assert.doesNotMatch(findingCatalog[name].fix, /package\.json/, name);
  }
  for (const size of Object.keys(pictureSizes))
    assert.ok(findingCatalog['picture-size-unknown'].fix.includes(size), size);
});

test('messages say what is wrong here; files name what a finding is about', () => {
  const message = (name) => finding(checkItemPage(cases[name]), name).message;
  const files = (name) => finding(checkItemPage(cases[name]), name).files;
  assert.equal(message('version-differs'), 'The listing says version 0.1.0, its artifact 0.2.0.');
  assert.equal(message('icon-not-square'), 'The icon is 64 × 48; an icon is square.');
  assert.deepEqual(files('icon-not-square'), ['icon.svg']);
  assert.match(message('cover-ratio'), /^The cover is 1600 × 900;/);
  assert.equal(message('cover-small'), 'The cover is 1000 pixels wide; at least 1280.');
  assert.deepEqual(files('cover-small'), ['cover.png']);
  assert.equal(
    message('picture-size-unknown'),
    'screenshots/01-overview-laptop.png is 1280 × 800, which is no standard size.',
  );
  assert.deepEqual(files('picture-size-unknown'), [images[0]]);
  assert.match(message('picture-heavy'), /has 2\.0 MB; a picture holds at most 2\.0 MB\.$/);
  assert.equal(message('pictures-too-many'), 'The page shows 11 pictures; at most 10.');
  assert.equal(
    message('pictures-missing'),
    'The page shows no pictures. This sort of item (feature with pages) needs them.',
  );
  assert.equal(message('summary-short'), 'The summary has 14 characters; at least 40.');
  assert.match(message('summary-long'), /^The summary has 1\d\d characters; at most 120\.$/);
  assert.equal(message('title-long'), 'The title has 31 characters; at most 30.');
  assert.match(message('text-short'), /^The page text has \d+ characters; at least 800\.$/);
  assert.match(message('text-long'), /^The page text has \d+ characters; at most 6000\.$/);
  assert.match(message('text-picture-not-listed'), /^The page text shows docs\/diagram\.png,/);
  assert.deepEqual(files('text-picture-not-listed'), ['docs/diagram.png']);
  assert.match(message('text-link-relative'), /^The page text links to docs\/guide\.md,/);
  assert.deepEqual(files('text-link-relative'), ['docs/guide.md'], 'only the relative link counts');
  assert.equal(
    message('tables-not-refreshed'),
    'The tables of what the package offers were not refreshed: src/settings.ts is not written as literals.',
  );
  assert.equal(files('tables-not-refreshed'), undefined, 'a source file is no file of the page');
  assert.equal(
    message('text-section-missing:what-you-get'),
    'The page text has no "What you get" section.',
  );
  assert.equal(
    message('text-section-missing:how-to-use'),
    'The page text has no "How to use it" section.',
  );
  assert.equal(
    message('text-section-missing:set-it-up'),
    'The listing names setup steps, and the page text has no "Set it up" section.',
  );
  assert.match(
    message('permissions-unexplained'),
    /\(prices\), and the page text does not say what it is for\.$/,
  );
  assert.equal(
    message('not-on-npm'),
    'price-badge@0.1.0 is not on npm yet; a marketplace lists a package once it is published there.',
  );
  assert.match(message('listing-invalid'), /^id: /);
  // Findings without a detail of their own say what the catalog says.
  for (const name of ['icon-missing', 'cover-missing', 'summary-default', 'text-raw-html'])
    assert.equal(message(name), findingCatalog[name].about, name);
});

test('errors come first, then the standard, tips and notes; only the first two block', () => {
  const input = withListing((listing, all) => {
    delete listing.docs;
    delete listing.icon;
    listing.artifact.version = '0.2.0';
    all.onNpm = false;
    all.package.keywords = [];
  });
  const result = checkItemPage(input);
  assert.deepEqual(
    result.findings.map((entry) => [entry.level, entry.name]),
    [
      ['error', 'version-differs'],
      ['standard', 'icon-missing'],
      ['tip', 'keywords-missing'],
      ['tip', 'docs-missing'],
      ['note', 'not-on-npm'],
    ],
  );
  assert.equal(result.ready, false);
  const tips = withListing((listing, all) => {
    delete listing.docs;
    all.onNpm = false;
    all.package = { agentsGuide: false, keywords: [], repository: false };
  });
  const tipsOnly = checkItemPage(tips);
  assert.equal(tipsOnly.ready, true, 'tips and notes never stand in the way');
  assert.equal(tipsOnly.findings.length, 5);
});

test('what was not measured or not asked is not judged', () => {
  const bare = checkItemPage({ sort: 'feature', listing: complete().listing });
  assert.deepEqual(bare, { standard: 1, sort: 'feature', ready: true, findings: [] });
  // Without pixel sizes the names still say which sizes are there.
  const noPhone = checkItemPage({
    sort: 'feature',
    listing: { ...complete().listing, images: [images[0], images[1]] },
  });
  assert.deepEqual(names(noPhone), ['pictures-no-phone']);
  // Pictures without standard names count by their pixels.
  const renamed = complete();
  renamed.listing.images = ['screenshots/a.png', 'screenshots/b.png'];
  renamed.files['screenshots/a.png'] = { width: 780, height: 1688 };
  renamed.files['screenshots/b.png'] = { width: 2880, height: 1800 };
  assert.deepEqual(
    names(checkItemPage(renamed)),
    ['pictures-no-dark'],
    'dark is read from the name',
  );
  // A whole-page picture is taller than its window and still a standard size.
  const tall = complete();
  tall.files[images[0]] = { width: 2880, height: 5200, bytes: 400_000 };
  assert.equal(checkItemPage(tall).ready, true);
  // A scale 1 file passes; so does a cover of exactly the smallest size.
  const small = complete();
  small.files[images[0]] = { width: 1440, height: 900 };
  small.files['cover.png'] = { width: coverStandard.width, height: coverStandard.height };
  assert.equal(checkItemPage(small).ready, true);
  assert.deepEqual(names(checkItemPage({ ...complete(), package: {} })), []);
  assert.deepEqual(
    names(checkItemPage({ ...complete(), package: { plugin: true }, onNpm: undefined })),
    [],
  );
});

test('fields the hand-in fills later are no error while they are pending', () => {
  const draft = withListing((listing) => {
    delete listing.id;
    delete listing.artifact.integrity;
  });
  assert.deepEqual(
    names(checkItemPage(draft)).filter((name) => name !== 'listing-invalid'),
    [],
  );
  assert.equal(names(checkItemPage(draft)).length, 2, 'id and integrity are missing');
  assert.equal(checkItemPage({ ...draft, pending: ['id'] }).findings.length, 1);
  assert.equal(checkItemPage({ ...draft, pending: ['integrity'] }).findings.length, 1);
  assert.equal(checkItemPage({ ...draft, pending: ['id', 'integrity'] }).ready, true);
  // Before the first hand-in the listing carries a placeholder for the publisher.
  const placeholder = withListing((listing) => {
    listing.id = '<publisher>/price-badge';
  });
  assert.deepEqual(names(checkItemPage(placeholder)), ['listing-invalid']);
  assert.equal(checkItemPage({ ...placeholder, pending: ['id'] }).ready, true);
  // Pending never hides an integrity that is there and wrong.
  const wrong = withListing((listing) => {
    listing.artifact.integrity = 'md5-abc';
  });
  assert.deepEqual(
    checkItemPage({ ...wrong, pending: ['id', 'integrity'] }).findings.map(
      (entry) => entry.message,
    ),
    ['artifact.integrity: Use the npm sha512 integrity.'],
  );

  // A starter's archive is packed when it is handed in.
  const starter = withListing((listing, input) => {
    input.sort = 'starter';
    listing.kind = 'bitakit.starter';
    delete listing.artifact;
    listing.images = [images[0], images[1], images[3]];
  });
  assert.deepEqual(names(checkItemPage(starter)), ['listing-invalid']);
  assert.deepEqual(checkItemPage({ ...starter, pending: ['artifact'] }).findings, []);
  assert.equal(checkItemPage({ ...starter, pending: ['artifact'] }).sort, 'starter');
});

test("problems another reader found are errors, with the reader's name", () => {
  const result = checkItemPage({
    ...complete(),
    issues: [
      { source: 'package.json', message: 'Add a "name".' },
      { message: 'marketplace/cover.png is missing.' },
    ],
  });
  assert.deepEqual(
    result.findings.map((entry) => [entry.name, entry.level, entry.message]),
    [
      ['listing-invalid', 'error', 'package.json: Add a "name".'],
      ['listing-invalid', 'error', 'marketplace/cover.png is missing.'],
    ],
  );
  assert.equal(result.ready, false);
  const empty = checkItemPage({ sort: 'feature', listing: undefined });
  assert.equal(empty.ready, false);
  assert.ok(names(empty).includes('listing-invalid'));
});

test('each sort asks for its own pictures', () => {
  const none = (sort) =>
    names(checkItemPage({ ...withListing((listing) => (listing.images = [])), sort }));
  for (const sort of itemSorts)
    assert.deepEqual(
      none(sort),
      sort === 'headless' || sort === 'skill' ? [] : ['pictures-missing'],
      sort,
    );
  // A headless item with one welcome picture is not asked for a phone or a dark one.
  const one = withListing((listing) => (listing.images = [images[0]]));
  assert.deepEqual(names(checkItemPage({ ...one, sort: 'headless' })), []);
  assert.deepEqual(names(checkItemPage({ ...one, sort: 'sign-in' })), [
    'pictures-no-phone',
    'pictures-no-dark',
  ]);
  assert.match(
    finding(
      checkItemPage({ ...withListing((listing) => (listing.images = [])), sort: 'app-layout' }),
      'pictures-missing',
    ).message,
    /^The page shows no pictures\. This sort of item \(app layout\) needs them\.$/,
  );
  // The looks' pictures: -wide is a laptop, scale 1 files are fine.
  const look = withListing((listing, input) => {
    listing.images = [
      'screenshots/01-sidebar-wide.png',
      'screenshots/02-sidebar-wide-dark.png',
      'screenshots/03-sidebar-phone.png',
    ];
    input.files['screenshots/01-sidebar-wide.png'] = { width: 1440, height: 900 };
    input.files['screenshots/02-sidebar-wide-dark.png'] = { width: 1440, height: 900 };
    input.files['screenshots/03-sidebar-phone.png'] = { width: 390, height: 844 };
    input.sort = 'app-layout';
  });
  assert.equal(checkItemPage(look).ready, true);
});

test('the text rules: sections, setup, pictures, install commands, permissions', () => {
  const text = (content, change = () => {}) =>
    names(
      checkItemPage(
        withListing((listing, input) => {
          input.text = { content };
          change(listing, input);
        }),
      ),
    );
  // Setup steps and the "Set it up" section go together.
  const setup = (listing) => {
    listing.needs = { plugins: [], setup: ['Add `PRICE_API_URL` to the environment.'] };
  };
  assert.deepEqual(text(pageText(['What you get', 'Set it up', 'How to use it']), setup), []);
  assert.deepEqual(text(pageText(), setup), ['text-section-missing:set-it-up']);
  // An empty "Set it up" heading promises nothing.
  assert.deepEqual(text(`${pageText()}\n## Set it up\n`), []);
  // A picture of the listing is fine; so is the cover; "./" is the same folder.
  assert.deepEqual(
    text(pageText(undefined, `![A price in the chosen currency](${images[0]})`)),
    [],
  );
  assert.deepEqual(text(pageText(undefined, '![Cover](./cover.png)')), []);
  assert.deepEqual(text(pageText(undefined, `![Again](./${images[1]})`)), []);
  // The icon is no picture of a page text: a marketplace shows it on cards and in the page's head.
  const logo = checkItemPage(
    withListing((_, input) => {
      input.text = { content: pageText(undefined, '![Cover](cover.png) ![Logo](./icon.svg)') };
    }),
  );
  assert.deepEqual(names(logo), ['text-picture-not-listed']);
  assert.equal(
    logo.findings[0].message,
    "The page text shows the icon (./icon.svg); a marketplace's page text shows only the cover and the listing's pictures.",
  );
  assert.deepEqual(logo.findings[0].files, ['./icon.svg']);
  // A picture written by reference is the picture its definition names.
  assert.deepEqual(text(pageText(undefined, '![A diagram][d]\n\n[d]: docs/diagram.png')), [
    'text-picture-not-listed',
  ]);
  assert.deepEqual(text(pageText(undefined, `![Overview][shot]\n\n[shot]: ${images[0]}`)), []);
  assert.deepEqual(
    text(
      pageText(
        undefined,
        '![a](https://example.com/a.png)\n\n![b](other.png)\n\n![a](https://example.com/a.png)',
      ),
    ),
    ['text-picture-not-listed', 'text-picture-not-listed'],
    'each picture once',
  );
  // Install commands count in code only, with every package manager.
  for (const command of [
    'npm install price-badge',
    'npm i price-badge',
    'npm add x',
    'pnpm add x',
    'yarn add x',
    'bun add x',
  ])
    assert.deepEqual(
      text(pageText(undefined, `Run \`${command}\`.`)),
      ['text-repeats-install'],
      command,
    );
  assert.deepEqual(text(pageText(undefined, 'After npm install price-badge it works.')), []);
  assert.deepEqual(text(pageText(undefined, '`npm install` alone and `npm test` are fine.')), []);
  // HTML comments (the outline's notes, the markers) are not raw HTML.
  assert.deepEqual(
    text(pageText(undefined, '<!-- BEGIN:bitakit-provides -->\n<!-- END:bitakit-provides -->')),
    [],
  );
  // Each added resource is named in "Permissions".
  const permissions = (listing) => {
    listing.permissions = {
      adds: { prices: ['update'], priceLists: ['read'] },
      checks: { orders: ['read'] },
    };
  };
  assert.deepEqual(text(pageText(), permissions), ['permissions-unexplained']);
  assert.deepEqual(
    text(`${pageText()}\n## Permissions\n\n- prices: to change a price.\n`, permissions),
    ['permissions-unexplained'],
    'priceLists is not explained',
  );
  assert.deepEqual(
    text(
      `${pageText()}\n## Permissions\n\n- Prices: to change a price.\n- PriceLists: to read lists.\n`,
      permissions,
    ),
    [],
    'the case does not matter; what it only checks needs no line',
  );
  // The package's own README is one finding, not a list of what it lacks.
  const readme = checkItemPage(
    withListing((_, input) => {
      input.text = {
        content: '# price-badge\n\n```sh\nnpm install price-badge\n```\n',
        packageReadme: true,
      };
    }),
  );
  assert.deepEqual(names(readme), ['text-is-package-readme']);
});

test('a required section with a heading and no text of its own counts as missing', () => {
  const check = (content, change = () => {}) =>
    checkItemPage(
      withListing((listing, input) => {
        input.text = { content };
        change(listing, input);
      }),
    );
  const message = (result) => result.findings.map((entry) => entry.message);
  // The outline's heading with nothing but its note: the steps are not written.
  const noSteps = check(
    `${pageText(['What you get', 'Good to know'])}\n## How to use it\n\n<!-- Two to five steps a person does. -->\n`,
  );
  assert.deepEqual(names(noSteps), ['text-section-missing:how-to-use']);
  assert.deepEqual(message(noSteps), ['The "How to use it" section of the page text is empty.']);
  assert.equal(noSteps.findings[0].fix, findingCatalog['text-section-missing:how-to-use'].fix);
  assert.equal(noSteps.ready, false);
  // "What you get" with its generated block still empty says nothing either; a table does.
  const noTable = check(
    `${pageText(['How to use it', 'Good to know'])}\n## What you get\n\n${emptyBlock}\n`,
  );
  assert.deepEqual(names(noTable), ['text-section-missing:what-you-get']);
  assert.deepEqual(message(noTable), ['The "What you get" section of the page text is empty.']);
  const { begin, end } = generatedBlocks.provides;
  const table = '| What | Details |\n| --- | --- |\n| Pages | `/price-badge` |';
  assert.deepEqual(
    names(
      check(
        `${pageText(['How to use it', 'Good to know'])}\n## What you get\n\n${begin}\n\n${table}\n\n${end}\n`,
      ),
    ),
    [],
  );
  // "Set it up" is required once the listing names setup steps.
  const setup = (listing) => {
    listing.needs = { plugins: [], setup: ['Add `PRICE_API_URL` to the environment.'] };
  };
  const noSetup = check(`${pageText()}\n## Set it up\n\n<!-- Explain each step. -->\n`, setup);
  assert.deepEqual(names(noSetup), ['text-section-missing:set-it-up']);
  assert.deepEqual(message(noSetup), [
    'The listing names setup steps, and the "Set it up" section of the page text is empty.',
  ]);
  // Whitespace is no text; a picture or a code block is.
  assert.deepEqual(
    names(check(`${pageText(['What you get', 'Good to know'])}\n## How to use it\n\n&nbsp;\n`)),
    ['text-section-missing:how-to-use'],
  );
  assert.deepEqual(
    names(
      check(
        `${pageText(['What you get', 'Good to know'])}\n## How to use it\n\n![The steps](${images[0]})\n`,
      ),
    ),
    [],
  );
  // The catalog says both cases, for the list of checks.
  for (const id of ['what-you-get', 'set-it-up', 'how-to-use'])
    assert.match(findingCatalog[`text-section-missing:${id}`].about, /empty/, id);
  // An empty "What you get" has a way out also where no table can be generated.
  assert.match(
    findingCatalog['text-section-missing:what-you-get'].fix,
    /npx bitakit marketplace check fills it.*, or say there what the package brings\.$/,
  );
});

test('tables that cannot be generated are a tip, raised only where the text has such tables', () => {
  const check = (unresolved, content = pageText(undefined, emptyBlock), packageReadme = false) =>
    checkItemPage(
      withListing((_, input) => {
        input.text = { content, packageReadme };
        if (unresolved) input.unresolved = unresolved;
      }),
    );
  const several = check(['src/events.ts', 'src/settings.ts']);
  assert.deepEqual(names(several), ['tables-not-refreshed']);
  assert.equal(several.findings[0].level, 'tip');
  assert.equal(several.ready, true, 'a tip never stands in the way');
  assert.equal(
    several.findings[0].message,
    'The tables of what the package offers were not refreshed: src/events.ts, src/settings.ts are not written as literals.',
  );
  // Nothing unresolved, or a caller that does not say: no finding.
  assert.deepEqual(names(check([])), []);
  assert.deepEqual(names(check(undefined)), []);
  // A text that keeps its tables by hand (no markers) has nothing to refresh.
  assert.deepEqual(names(check(['src/settings.ts'], pageText())), []);
  // The configuration block alone counts as well.
  const { begin, end } = generatedBlocks.configuration;
  assert.deepEqual(names(check(['src/settings.ts'], pageText(undefined, `${begin}\n${end}`))), [
    'tables-not-refreshed',
  ]);
  // The package's own README is not the page's text: one finding says so, no other.
  assert.deepEqual(names(check(['src/settings.ts'], pageText(undefined, emptyBlock), true)), [
    'text-is-package-readme',
  ]);
  // Among the tips it comes first: it is about the text, which stands before package.json.
  const tips = checkItemPage(
    withListing((listing, input) => {
      delete listing.docs;
      input.text = { content: pageText(undefined, emptyBlock) };
      input.unresolved = ['src/settings.ts'];
      input.package.keywords = [];
    }),
  );
  assert.deepEqual(names(tips), ['tables-not-refreshed', 'keywords-missing', 'docs-missing']);
});

test('the summary and the title are measured without the space around them', () => {
  const summary = (value) =>
    names(checkItemPage(withListing((listing) => (listing.summary = value))));
  assert.deepEqual(summary('x'.repeat(wordLimits.summary.min)), []);
  assert.deepEqual(summary('x'.repeat(wordLimits.summary.min - 1)), ['summary-short']);
  assert.deepEqual(summary('x'.repeat(wordLimits.summary.max)), []);
  assert.deepEqual(summary('x'.repeat(wordLimits.summary.max + 1)), ['summary-long']);
  assert.deepEqual(summary(`  ${'x'.repeat(wordLimits.summary.max)}  `), []);
  assert.deepEqual(summary('Notes plugin for BitaKit apps'), ['summary-default']);
  assert.deepEqual(summary('A NOTES PLUGIN FOR BITAKIT APPS.'), ['summary-default']);
  assert.deepEqual(
    summary('Keep notes beside every record; a plugin for BitaKit apps and teams.'),
    [],
  );
  const title = (value) => names(checkItemPage(withListing((listing) => (listing.title = value))));
  assert.deepEqual(title('x'.repeat(wordLimits.title.max)), []);
  assert.deepEqual(title('x'.repeat(wordLimits.title.max + 1)), ['title-long']);
});

test('the sections a page of an item should have', () => {
  assert.deepEqual(sectionsFor({}), [
    'what-you-get',
    'how-to-use',
    'extend-it',
    'good-to-know',
    'support',
  ]);
  assert.deepEqual(sectionsFor({ setup: true, settings: true, permissions: true }), [
    'what-you-get',
    'set-it-up',
    'how-to-use',
    'configuration',
    'permissions',
    'extend-it',
    'good-to-know',
    'support',
  ]);
  assert.deepEqual(sectionsFor({ settings: true }).includes('configuration'), true);
  assert.deepEqual(sectionsFor({ settings: true }).includes('permissions'), false);
});
