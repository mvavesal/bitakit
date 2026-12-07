import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  coverStandard,
  findingCatalog,
  generatedBlocks,
  pageOutline,
  pictureFileName,
  pictureLimits,
  pictureSizes,
  readPageText,
  wordLimits,
} from '@bitakit/marketplace-format';
import { checkMarketplacePage, formatCheck } from '../src/marketplace-check.mjs';
import { publish } from '../src/publish.mjs';
import { bitakitWith, project } from './helpers.mjs';

const integrity = 'sha512-' + 'a'.repeat(86) + '==';

/** npm as a function: `has` says whether it has the version; `calls` records what was asked. */
function registry(has = true) {
  const calls = [];
  return {
    calls,
    fetch: async (url) => {
      calls.push(String(url));
      return has
        ? new Response(JSON.stringify({ dist: { integrity } }), { status: 200 })
        : new Response('{}', { status: 404 });
    },
  };
}
const neverAsked = () => assert.fail('npm is not asked');

/** The first bytes of a PNG of this pixel size (all a size reader needs), padded to `bytes`. */
function png(width, height, bytes = 0) {
  const header = Buffer.alloc(33);
  header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12, 'ascii');
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  header.set([8, 6, 0, 0, 0], 24);
  return Buffer.concat([header, Buffer.alloc(Math.max(0, bytes - header.length))]);
}
const svg = (width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"/>`;
/** A picture with a standard name at its standard pixel size, as `[file, bytes]`. */
const shot = (index, scene, size, dark = false) => {
  const { width, height, scale } = pictureSizes[size];
  return [
    `marketplace/screenshots/${pictureFileName({ index, scene, size, dark })}`,
    png(width * scale, height * scale),
  ];
};
/** Writes binary files, which the project helper would turn into JSON. */
async function binary(root, files) {
  for (const [file, bytes] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), bytes);
  }
}
const read = (root, file) => readFile(path.join(root, file), 'utf8');
const names = (result) => result.findings.map((finding) => finding.name);
const finding = (result, name) => result.findings.find((entry) => entry.name === name);

/** A plugin package as the generator leaves it: a page, an Action, a setting, an empty page folder. */
const scaffold = (extra = {}) => ({
  'package.json': {
    name: 'price-badge',
    version: '0.1.0',
    description: 'Price badge plugin for BitaKit apps.',
    type: 'module',
    files: ['dist'],
    bitakit: { plugin: './plugin', id: 'price-badge' },
  },
  'README.md':
    '# price-badge\n\nA BitaKit plugin package.\n\n```sh\nnpm install\nnpm run dev\n```\n',
  'AGENTS.md': '# price-badge\n',
  'src/ui/pages/index.tsx': 'export default function Page() {\n  return null;\n}\n',
  'src/actions/open.ts':
    "import { defineAction } from '@bitakit/core';\n\nexport default defineAction({ title: 'Open price badge', href: '/price-badge' });\n",
  'src/settings.ts':
    "import { defineSettings, setting } from '@bitakit/core';\n\nexport default defineSettings({ currency: setting({ default: 'EUR' }) }, { title: 'Price badge' });\n",
  ...extra,
});

const goodManifest = (extra = {}) => ({
  name: '@acme/price-badge',
  version: '0.1.0',
  description: 'Show a price in the currency people choose, with a one-click discount.',
  type: 'module',
  homepage: 'https://example.com/price-badge',
  keywords: ['bitakit', 'price'],
  repository: { type: 'git', url: 'git+https://example.com/acme/price-badge.git' },
  files: ['dist', 'README.md', 'AGENTS.md', 'CLAUDE.md'],
  bitakit: { plugin: './plugin', id: 'price-badge', title: 'Price badge' },
  ...extra,
});

/** A page text that follows the outline, with both generated blocks still empty. */
const pageText = (extra = '') => `# Price badge

Price badge shows the price of a product in the currency a person chose in Settings. It is made
for shops and catalogues that sell in more than one country: the amount is formatted the way the
chosen currency is written, and one click applies the discount of the day. Nothing has to be
configured before the first price appears on the page.

![The price badge on a laptop](screenshots/${pictureFileName({ index: 1, scene: 'overview', size: 'laptop', dark: false })})

## What you get

${generatedBlocks.provides.begin}
${generatedBlocks.provides.end}

## How to use it

1. Open **Price badge** from the navigation of your app.
2. Choose the currency under Settings, in the section named after the plugin.
3. Press **Apply discount** to lower the price shown by ten percent; press **Reset** to bring
   the list price back.

## Configuration

${generatedBlocks.configuration.begin}
${generatedBlocks.configuration.end}

## Good to know

The badge formats amounts with the browser's own number formatting, so it follows the language
of the app. Prices are not converted between currencies: the amount stays as it is and only its
notation changes. The chosen currency is kept per person, in the place the app keeps settings.
${extra}`;

/** A package whose page meets the standard: icon, cover, the feature set of pictures, the text. */
async function readyPackage(t, { files = {}, pictures = {} } = {}) {
  const root = await project(
    scaffold({
      'package.json': goodManifest(),
      'marketplace/listing.json': { id: 'acme/price-badge' },
      'marketplace/README.md': pageText(),
      'marketplace/icon.svg': svg(64, 64),
      ...files,
    }),
    t,
  );
  await binary(root, {
    'marketplace/cover.png': png(
      coverStandard.width * coverStandard.scale,
      coverStandard.height * coverStandard.scale,
    ),
    ...Object.fromEntries([
      shot(1, 'overview', 'laptop'),
      shot(2, 'overview', 'laptop', true),
      shot(3, 'overview', 'tablet'),
      shot(4, 'overview', 'phone'),
    ]),
    ...pictures,
  });
  return root;
}

test('an untouched scaffold: every finding by name, with its level and fix from the catalog', async (t) => {
  const root = await project(scaffold(), t);
  const result = await checkMarketplacePage({ cwd: root, offline: true, fetch: neverAsked });
  assert.deepEqual(
    { ...result, findings: undefined },
    {
      version: 1,
      item: '<publisher>/price-badge',
      itemVersion: '0.1.0',
      sort: 'feature',
      standard: 1,
      ready: false,
      findings: undefined,
      wrote: [],
    },
  );
  // No id and no integrity yet: both are filled at the hand-in, so neither is an error.
  assert.deepEqual(names(result), [
    'icon-missing',
    'cover-missing',
    'pictures-missing',
    'summary-default',
    'text-is-package-readme',
    'agents-guide-not-shipped',
    'keywords-missing',
    'repository-missing',
    'docs-missing',
  ]);
  for (const entry of result.findings) {
    assert.deepEqual(Object.keys(entry), ['name', 'level', 'message', 'fix', 'files']);
    assert.equal(entry.level, findingCatalog[entry.name].level);
    assert.equal(entry.fix, findingCatalog[entry.name].fix);
    assert.ok(entry.message);
    assert.ok(Array.isArray(entry.files));
  }
  assert.match(
    finding(result, 'pictures-missing').message,
    /This sort of item \(feature with pages\) needs them/,
  );
  // Nothing was created: the check never writes a page that is not there.
  await assert.rejects(read(root, 'marketplace/README.md'), { code: 'ENOENT' });
});

test('a page that meets the standard is ready', async (t) => {
  const root = await readyPackage(t);
  const npm = registry();
  const result = await checkMarketplacePage({ cwd: root, env: {}, fetch: npm.fetch });
  assert.deepEqual(result.findings, []);
  assert.equal(result.ready, true);
  assert.equal(result.item, 'acme/price-badge');
  assert.equal(result.sort, 'feature');
  // npm was asked for exactly this version, and nothing else was.
  assert.deepEqual(npm.calls, ['https://registry.npmjs.org/@acme%2Fprice-badge/0.1.0']);
});

test('what the hand-in fills later is pending, not an error; npm not having the version is a note', async (t) => {
  const root = await readyPackage(t, { files: { 'marketplace/listing.json': {} } });
  const result = await checkMarketplacePage({ cwd: root, env: {}, fetch: registry(false).fetch });
  assert.equal(result.item, '<publisher>/price-badge');
  assert.deepEqual(names(result), ['not-on-npm']);
  assert.equal(result.findings[0].level, 'note');
  assert.match(result.findings[0].message, /@acme\/price-badge@0\.1\.0 is not on npm yet/);
  // A note never stands in the way.
  assert.equal(result.ready, true);

  // What the listing or package.json gets wrong is an error, as publish says it.
  const wrong = await readyPackage(t, {
    files: {
      'marketplace/listing.json': {
        id: 'acme/price-badge',
        version: '9.9.9',
        cover: 'banner.png',
      },
    },
  });
  const refused = await checkMarketplacePage({ cwd: wrong, offline: true });
  assert.equal(refused.ready, false);
  assert.deepEqual(
    refused.findings.filter((entry) => entry.level === 'error').map((entry) => entry.message),
    [
      'marketplace/listing.json: version is "9.9.9", but package.json says "0.1.0". Remove the field.',
      'marketplace/listing.json: listing.json names banner.png, but the folder has no such file.',
    ],
  );
  assert.ok(
    refused.findings.every((entry) => entry.level !== 'error' || entry.name === 'listing-invalid'),
  );
});

test('--offline never asks npm; an npm that cannot be reached leaves the answer unknown', async (t) => {
  const root = await readyPackage(t);
  const offline = await checkMarketplacePage({ cwd: root, offline: true, fetch: neverAsked });
  assert.deepEqual(offline.findings, []);
  assert.equal(offline.ready, true);

  const lines = [];
  const unreachable = await checkMarketplacePage({
    cwd: root,
    env: {},
    log: (line) => lines.push(line),
    fetch: async () => {
      throw new TypeError('fetch failed');
    },
  });
  assert.deepEqual(unreachable.findings, []);
  assert.match(lines.join('\n'), /npm could not be reached.*stays unknown/);
});

test('the generated tables are written once, between their markers only', async (t) => {
  const root = await readyPackage(t);
  const before = await read(root, 'marketplace/README.md');
  const first = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(first.wrote, ['marketplace/README.md']);
  const filled = await read(root, 'marketplace/README.md');
  assert.match(filled, /\| Pages \| `\/price-badge`, `\/settings\/price-badge` \|/);
  assert.match(filled, /\| Actions \| `price-badge\.open` \(Open price badge\) \|/);
  assert.match(filled, /\| `price-badge\.currency` \| `"EUR"` \| user \|/);
  // Everything outside the markers is as it was written.
  const outside = (text) => {
    let rest = text;
    for (const { begin, end } of Object.values(generatedBlocks))
      rest = `${rest.slice(0, rest.indexOf(begin) + begin.length)}${rest.slice(rest.indexOf(end))}`;
    return rest;
  };
  assert.equal(outside(filled), outside(before));

  // A second run finds them current and writes nothing.
  const second = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(second.wrote, []);
  assert.equal(await read(root, 'marketplace/README.md'), filled);

  // From a subfolder the file is named as seen from there.
  await writeFile(path.join(root, 'marketplace/README.md'), before);
  const nested = await checkMarketplacePage({ cwd: path.join(root, 'src'), offline: true });
  assert.deepEqual(nested.wrote, ['../marketplace/README.md']);

  // A text without markers stays as it is, and the package's own README is never written.
  const { begin, end } = generatedBlocks.provides;
  const plain = await project(scaffold({ 'README.md': `# price-badge\n\n${begin}\n${end}\n` }), t);
  assert.deepEqual((await checkMarketplacePage({ cwd: plain, offline: true })).wrote, []);
  assert.equal(await read(plain, 'README.md'), `# price-badge\n\n${begin}\n${end}\n`);
  await assert.rejects(read(plain, 'marketplace/README.md'), { code: 'ENOENT' });
});

test('pictures: sizes that are no standard, heavy files, too many, no phone and no dark', async (t) => {
  const many = Object.fromEntries(
    Array.from({ length: pictureLimits.count - 4 }, (_, index) =>
      shot(index + 7, `step${index}`, 'laptop'),
    ),
  );
  const root = await readyPackage(t, {
    pictures: {
      'marketplace/screenshots/05-settings-laptop.png': png(1000, 700),
      'marketplace/screenshots/06-dialog-laptop.png': png(
        pictureSizes.laptop.width,
        pictureSizes.laptop.height,
        pictureLimits.bytes + 1,
      ),
      ...many,
    },
  });
  const result = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(names(result), ['picture-size-unknown', 'picture-heavy', 'pictures-too-many']);
  assert.equal(result.ready, false);
  const unknown = finding(result, 'picture-size-unknown');
  assert.match(unknown.message, /05-settings-laptop\.png is 1000 × 700/);
  assert.deepEqual(unknown.files, ['screenshots/05-settings-laptop.png']);
  // A scale 1 picture of a standard size passes; only its weight is reported.
  assert.deepEqual(finding(result, 'picture-heavy').files, ['screenshots/06-dialog-laptop.png']);
  assert.match(
    finding(result, 'pictures-too-many').message,
    new RegExp(`${pictureLimits.count + 2} pictures; at most ${pictureLimits.count}`),
  );

  // One laptop picture in light: a feature also shows a phone and dark.
  const few = await project(
    scaffold({
      'package.json': goodManifest(),
      'marketplace/listing.json': { id: 'acme/price-badge' },
      'marketplace/README.md': pageText(),
      'marketplace/icon.svg': svg(64, 32),
    }),
    t,
  );
  await binary(few, {
    'marketplace/cover.png': png(1280, 720),
    ...Object.fromEntries([shot(1, 'overview', 'laptop')]),
  });
  const lacking = await checkMarketplacePage({ cwd: few, offline: true });
  assert.deepEqual(names(lacking), [
    'icon-not-square',
    'cover-ratio',
    'pictures-no-phone',
    'pictures-no-dark',
  ]);
  assert.match(finding(lacking, 'icon-not-square').message, /64 × 32/);
  assert.deepEqual(finding(lacking, 'cover-ratio').files, ['cover.png']);

  await binary(few, { 'marketplace/cover.png': png(640, 320) });
  const small = await checkMarketplacePage({ cwd: few, offline: true });
  assert.match(
    finding(small, 'cover-small').message,
    new RegExp(`640 pixels wide; at least ${coverStandard.width}`),
  );
});

test('the page text: short, without its sections, raw HTML, an install command, a picture the listing does not name', async (t) => {
  const root = await readyPackage(t, {
    files: {
      'marketplace/README.md':
        '# Price badge\n\n<div align="center">A badge.</div>\n\n![Extra](extra.png)\n\n## Set it up\n\nAdd the currency.\n\n```sh\nnpm install @acme/price-badge\n```\n',
    },
  });
  const result = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(names(result), [
    'text-short',
    'text-section-missing:what-you-get',
    'text-section-missing:how-to-use',
    'setup-undeclared',
    'text-picture-not-listed',
    'text-raw-html',
    'text-repeats-install',
  ]);
  assert.match(
    finding(result, 'text-short').message,
    new RegExp(`characters; at least ${wordLimits.text.min}`),
  );
  assert.deepEqual(finding(result, 'text-picture-not-listed').files, ['extra.png']);
  // No table to write: the text has no markers.
  assert.deepEqual(result.wrote, []);

  // Setup steps the listing names want their section in the text.
  const steps = await readyPackage(t, {
    files: {
      'marketplace/listing.json': {
        id: 'acme/price-badge',
        needs: { setup: ['Add PRICE_API_URL to the environment.'] },
      },
    },
  });
  assert.deepEqual(names(await checkMarketplacePage({ cwd: steps, offline: true })), [
    'text-section-missing:set-it-up',
  ]);

  // A package without any README has an empty page text.
  const none = await readyPackage(t);
  await rm(path.join(none, 'marketplace/README.md'));
  await rm(path.join(none, 'README.md'));
  const empty = await checkMarketplacePage({ cwd: none, offline: true });
  assert.deepEqual(names(empty), [
    'text-short',
    'text-section-missing:what-you-get',
    'text-section-missing:how-to-use',
  ]);
  assert.match(finding(empty, 'text-short').message, /has 0 characters/);
});

test('permissions the source adds want a line each in the text', async (t) => {
  const permissions =
    "import { definePermissions } from '@bitakit/core';\n\nexport default definePermissions({ price: ['edit'], discount: ['apply'] });\n";
  const root = await readyPackage(t, { files: { 'src/permissions.ts': permissions } });
  const result = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(names(result), ['permissions-unexplained']);
  assert.match(result.findings[0].message, /\(discount, price\).*what each is for/);

  // One resource explained: the other is still named.
  await writeFile(
    path.join(root, 'marketplace/README.md'),
    pageText('\n## Permissions\n\n- `price`: changing the list price of a product.\n'),
  );
  const half = await checkMarketplacePage({ cwd: root, offline: true });
  assert.match(half.findings[0].message, /\(discount\).*what it is for/);

  await writeFile(
    path.join(root, 'marketplace/README.md'),
    pageText(
      '\n## Permissions\n\n- `price`: changing the list price of a product.\n- `discount`: applying the discount of the day.\n',
    ),
  );
  const explained = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(explained.findings, []);
  assert.equal(explained.ready, true);

  // Permissions that are not written as literals cannot be read, as the build says.
  await writeFile(
    path.join(root, 'src/permissions.ts'),
    "import { definePermissions } from '@bitakit/core';\nimport { table } from './table';\n\nexport default definePermissions(table);\n",
  );
  const unread = await checkMarketplacePage({ cwd: root, offline: true });
  assert.equal(unread.ready, false);
  assert.deepEqual(names(unread), ['listing-invalid']);
  assert.match(
    unread.findings[0].message,
    /^src: .*could not read the permissions of permissions\.ts/,
  );
});

test('an app is checked as a starter; a package without a plugin entry is not a plugin', async (t) => {
  const root = await project(
    {
      'package.json': {
        name: 'storefront',
        version: '1.2.0',
        private: true,
        description: 'A shop front with a catalogue, a basket and a checkout page.',
        dependencies: { next: '16.0.0' },
      },
      'README.md': '# Storefront\n',
      'marketplace/icon.svg': svg(64, 64),
    },
    t,
  );
  // An app is not on npm: nothing is asked, also without --offline.
  const result = await checkMarketplacePage({ cwd: root, env: {}, fetch: neverAsked });
  assert.equal(result.sort, 'starter');
  assert.equal(result.item, '<publisher>/storefront');
  assert.equal(result.itemVersion, '1.2.0');
  // The archive is packed at the hand-in, so a missing artifact is no error; what package.json
  // says about an npm package (keywords, a repository, AGENTS.md in "files") is not asked.
  assert.deepEqual(names(result), [
    'cover-missing',
    'pictures-missing',
    'text-is-package-readme',
    'docs-missing',
  ]);
  assert.match(
    finding(result, 'pictures-missing').message,
    /This sort of item \(starter\) needs them/,
  );

  // What publish --starter wrote into the folder marks an app without a known framework.
  const marked = await project(
    {
      'package.json': { name: 'kiosk', version: '1.0.0', description: 'A kiosk app.' },
      'marketplace/listing.json': { id: 'acme/kiosk', kind: 'bitakit.starter' },
    },
    t,
  );
  const kiosk = await checkMarketplacePage({ cwd: marked, fetch: neverAsked });
  assert.equal(kiosk.sort, 'starter');
  assert.ok(!names(kiosk).includes('not-a-plugin'));
  assert.ok(!names(kiosk).includes('listing-invalid'));

  // Neither a plugin package nor an app: apps cannot discover it.
  const plain = await project(
    {
      'package.json': {
        name: 'price-tools',
        version: '1.0.0',
        description: 'Helpers that format a price in the currency a person chose.',
      },
    },
    t,
  );
  const tools = await checkMarketplacePage({ cwd: plain, offline: true });
  assert.equal(names(tools)[0], 'not-a-plugin');
  assert.equal(tools.findings[0].level, 'error');
  assert.equal(tools.ready, false);

  await assert.rejects(
    checkMarketplacePage({ cwd: path.parse(root).root, offline: true }),
    /No package\.json found/,
  );
});

test('a source that cannot be read is said, and a package without one is checked by its page', async (t) => {
  const root = await readyPackage(t, {
    files: { 'src/permissions.ts': 'export const helper = 1;\n' },
  });
  const result = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(names(result), ['listing-invalid']);
  assert.match(result.findings[0].message, /^src: .*permissions\.ts has no default export/);
  // The refused permissions file does not take the rest of the source with it: the package still
  // has its page, so it is a feature with its picture rules, and its tables are still written.
  assert.equal(result.sort, 'feature');
  assert.deepEqual(result.wrote, ['marketplace/README.md']);
  assert.match(await read(root, 'marketplace/README.md'), /\| Pages \| `\/price-badge`/);

  // No src folder (only a build is there): nothing is known about pages, so no picture is asked,
  // and no table can be generated. Without the picture the outline shows: this page has none.
  const noPicture = pageText().replace(/^!\[.*\n\n/m, '');
  const built = await project(
    {
      'package.json': goodManifest(),
      'AGENTS.md': '# price-badge\n',
      'marketplace/listing.json': { id: 'acme/price-badge' },
      'marketplace/README.md': noPicture,
      'marketplace/icon.svg': svg(64, 64),
    },
    t,
  );
  await binary(built, { 'marketplace/cover.png': png(1280, 640) });
  const bare = await checkMarketplacePage({ cwd: built, offline: true });
  assert.equal(bare.sort, 'headless');
  // The block stays empty, and an empty "What you get" is no section.
  assert.deepEqual(names(bare), ['text-section-missing:what-you-get']);
  assert.deepEqual(bare.wrote, []);
  // The writer's own words under the heading are enough.
  const { end } = generatedBlocks.provides;
  await writeFile(
    path.join(built, 'marketplace/README.md'),
    noPicture.replace(end, `${end}\n\nA service that formats a price, and a currency setting.`),
  );
  const headless = await checkMarketplacePage({ cwd: built, offline: true });
  assert.equal(headless.sort, 'headless');
  assert.deepEqual(headless.findings, []);
  assert.deepEqual(headless.wrote, []);
});

test('a permission the listing format refuses is said with its source file and its name', async (t) => {
  const declare = (record) =>
    `import { definePermissions } from '@bitakit/core';\n\nexport default definePermissions(${record});\n`;
  const reason = 'Start with a lowercase letter; use letters, digits and "-".';
  const root = await readyPackage(t, {
    files: { 'src/permissions.ts': declare("{ price_list: ['update'] }") },
  });
  const resource = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(
    resource.findings.map((entry) => [entry.name, entry.message]),
    [
      [
        'listing-invalid',
        `src/permissions.ts: A listing refuses the resource "price_list": ${reason}`,
      ],
    ],
  );
  assert.equal(resource.sort, 'feature');

  // The refused part can be an operation, or a resource without one; each is named.
  await writeFile(
    path.join(root, 'src/permissions.ts'),
    declare("{ prices: ['update', 'Read_all'], discounts: [] }"),
  );
  const parts = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(
    parts.findings.map((entry) => entry.message),
    [
      'src/permissions.ts: A listing refuses the resource "discounts": List at least one operation.',
      `src/permissions.ts: A listing refuses the operation "Read_all" of the resource "prices": ${reason}`,
    ],
  );

  // What a server operation asks of its caller is read the same way, and named by the operation.
  const server = await readyPackage(t, {
    files: {
      'src/server/actions/update.ts':
        "import { defineAction } from '@bitakit/core/server';\n\nexport default defineAction({ access: { permission: { price_list: ['update'] } }, execute: () => 'done' });\n",
    },
  });
  const access = await checkMarketplacePage({ cwd: server, offline: true });
  assert.deepEqual(
    access.findings.filter((entry) => entry.level === 'error').map((entry) => entry.message),
    [
      `src: A listing refuses the resource "price_list" in the access of server:price-badge.update: ${reason}`,
    ],
  );
  // No message speaks of a built file: the check read the source.
  for (const result of [resource, parts, access])
    for (const entry of result.findings) assert.doesNotMatch(entry.message, /dist\//);
});

test('a page skeleton nobody wrote into is not ready, however much its tables list', async (t) => {
  const picture = `screenshots/${pictureFileName({ index: 1, scene: 'overview', size: 'laptop', dark: false })}`;
  // What `marketplace init` writes: the outline with its notes, and the two generated blocks.
  const outline = pageOutline({ title: 'Price badge', picture, settings: true });
  const root = await readyPackage(t, { files: { 'marketplace/README.md': outline } });
  const fresh = await checkMarketplacePage({ cwd: root, offline: true });
  assert.deepEqual(fresh.wrote, ['marketplace/README.md']);
  assert.deepEqual(names(fresh), ['text-short', 'text-section-missing:how-to-use']);
  assert.equal(
    finding(fresh, 'text-section-missing:how-to-use').message,
    'The "How to use it" section of the page text is empty.',
  );

  // Eight Actions and eight settings: the tables alone are longer than the shortest page text.
  const many = Array.from({ length: 8 }, (_, index) => `item${index + 1}`);
  const large = await readyPackage(t, {
    files: {
      'marketplace/README.md': outline,
      ...Object.fromEntries(
        many.map((name) => [
          `src/actions/${name}.ts`,
          `import { defineAction } from '@bitakit/core';\n\nexport default defineAction({ title: 'Apply the ${name} rule to the price', execute: () => {} });\n`,
        ]),
      ),
      'src/settings.ts': `import { defineSettings, setting } from '@bitakit/core';\n\nexport default defineSettings({ ${many.map((name) => `${name}: setting({ default: 'EUR' })`).join(', ')} }, { title: 'Price badge' });\n`,
    },
  });
  const result = await checkMarketplacePage({ cwd: large, offline: true });
  assert.ok(
    readPageText(await read(large, 'marketplace/README.md')).length >= wordLimits.text.min,
    'the generated tables pass the length',
  );
  assert.deepEqual(names(result), ['text-section-missing:how-to-use']);
  assert.equal(result.ready, false);
  assert.match(formatCheck(result).at(-1), /^Not ready: 1 standard finding remains\./);
});

test('tables are not rewritten from a source that is not written as literals', async (t) => {
  const root = await readyPackage(t);
  const npm = registry();
  const first = await checkMarketplacePage({ cwd: root, env: {}, fetch: npm.fetch });
  assert.deepEqual(first.wrote, ['marketplace/README.md']);
  assert.deepEqual(first.findings, []);
  const filled = await read(root, 'marketplace/README.md');
  assert.match(filled, /\| Settings \| `price-badge\.currency` \|/);

  // The settings record moves into a constant: the record of what the package offers has no
  // settings any more and names the file as unresolved.
  await writeFile(
    path.join(root, 'src/settings.ts'),
    "import { defineSettings, setting } from '@bitakit/core';\n\nconst all = { currency: setting({ default: 'EUR' }) };\n\nexport default defineSettings(all, { title: 'Price badge' });\n",
  );
  const second = await checkMarketplacePage({ cwd: root, env: {}, fetch: npm.fetch });
  // The tables keep the rows that were right, and a tip says why they were not refreshed.
  assert.deepEqual(second.wrote, []);
  assert.equal(await read(root, 'marketplace/README.md'), filled);
  assert.deepEqual(
    second.findings.map(({ name, level, message, fix }) => ({ name, level, message, fix })),
    [
      {
        name: 'tables-not-refreshed',
        level: 'tip',
        message:
          'The tables of what the package offers were not refreshed: src/settings.ts is not written as literals.',
        fix: findingCatalog['tables-not-refreshed'].fix,
      },
    ],
  );
  assert.equal(second.ready, true, 'a tip never stands in the way');
  assert.match(
    formatCheck(second).join('\n'),
    /\n\nTips:\n {2}tables-not-refreshed {2}.*src\/settings\.ts/,
  );

  // The dry run reads the same fact, so it lists the same finding.
  const dry = await publish({ cwd: root, dryRun: true, env: {}, fetch: npm.fetch });
  assert.deepEqual(dry.check.findings, second.findings);

  // A text that keeps its tables by hand (no markers) has nothing to refresh.
  await writeFile(
    path.join(root, 'marketplace/README.md'),
    filled.replace(/<!-- (?:BEGIN|END):[a-z-]+ -->\n/g, ''),
  );
  const byHand = await checkMarketplacePage({ cwd: root, env: {}, fetch: npm.fetch });
  assert.deepEqual(byHand.findings, []);
});

test('AGENTS.md counts as shipped the way npm reads "files"', async (t) => {
  const guide = async (files, { withGuide = true } = {}) => {
    const { files: _listed, ...manifest } = goodManifest();
    const root = await readyPackage(t, {
      files: { 'package.json': files === undefined ? manifest : { ...manifest, files } },
    });
    if (!withGuide) await rm(path.join(root, 'AGENTS.md'));
    return names(await checkMarketplacePage({ cwd: root, offline: true }));
  };
  // Named, in each spelling npm takes for a root file; or no "files" at all.
  assert.deepEqual(await guide(['dist', 'AGENTS.md']), []);
  assert.deepEqual(await guide(['dist', './AGENTS.md']), []);
  assert.deepEqual(await guide(['dist', '/AGENTS.md']), []);
  assert.deepEqual(await guide(undefined), []);
  // A pattern may or may not take the file: unknown, so nothing is said.
  for (const pattern of ['*.md', 'AGENTS.*', '{AGENTS,CLAUDE}.md', '[A-Z]*.md', '!docs'])
    assert.deepEqual(await guide(['dist', pattern]), [], pattern);
  // Left out, or not there at all (a pattern cannot ship a file that does not exist).
  assert.deepEqual(await guide(['dist', 'README.md']), ['agents-guide-not-shipped']);
  assert.deepEqual(await guide(['dist', 'docs/AGENTS.md']), ['agents-guide-not-shipped']);
  assert.deepEqual(await guide(undefined, { withGuide: false }), ['agents-guide-not-shipped']);
  assert.deepEqual(await guide(['dist', '*.md'], { withGuide: false }), [
    'agents-guide-not-shipped',
  ]);
});

test('formatCheck: findings by level with their fixes, then what is left and the next command', async (t) => {
  const root = await project(scaffold(), t);
  const lines = formatCheck(await checkMarketplacePage({ cwd: root, offline: true }));
  assert.equal(lines[0], '<publisher>/price-badge 0.1.0 (Feature with pages), page standard 1');
  const text = lines.join('\n');
  assert.ok(
    text.includes(
      `\n\nStandard (what a good page still lacks):\n  icon-missing  ${findingCatalog['icon-missing'].about}\n    fix: ${findingCatalog['icon-missing'].fix}\n`,
    ),
    text,
  );
  assert.ok(
    text.includes(
      `\n\nTips:\n  agents-guide-not-shipped  ${findingCatalog['agents-guide-not-shipped'].about}\n    fix: ${findingCatalog['agents-guide-not-shipped'].fix}\n`,
    ),
  );
  // Levels in order, and no heading for a level without findings.
  assert.ok(text.indexOf('Standard (') < text.indexOf('Tips:'));
  assert.doesNotMatch(text, /Errors|Notes:/);
  assert.equal(
    lines.at(-1),
    'Not ready: 5 standard findings remain. Fix by name, then run npx bitakit marketplace check again.',
  );
  assert.equal(lines.at(-2), '');

  const ready = await readyPackage(t, { files: { 'marketplace/listing.json': {} } });
  const done = formatCheck(
    await checkMarketplacePage({ cwd: ready, env: {}, fetch: registry(false).fetch }),
  );
  const output = done.join('\n');
  assert.match(
    output,
    /\n\nNotes:\n {2}not-on-npm {2}@acme\/price-badge@0\.1\.0 is not on npm yet/,
  );
  assert.match(output, /\n\nWrote \(commit it\):\n {2}- marketplace\/README\.md\n/);
  assert.equal(
    done.at(-1),
    'Ready: the page meets the standard. Next: npx bitakit publish --dry-run',
  );

  // Errors come first and are counted beside the standard findings.
  const wrong = await project(scaffold({ 'marketplace/listing.json': { version: '9.9.9' } }), t);
  const refused = formatCheck(await checkMarketplacePage({ cwd: wrong, offline: true }));
  assert.ok(
    refused.indexOf('Errors (a marketplace refuses the hand-in):') <
      refused.indexOf('Standard (what a good page still lacks):'),
  );
  assert.match(refused.at(-1), /^Not ready: 1 error and 5 standard findings remain\./);
});

test('bitakit marketplace check exits 0 only when the page is ready', async (t) => {
  const root = await project(scaffold(), t);
  const run = await bitakitWith({}, root, 'marketplace', 'check', '--offline', '--json');
  assert.equal(run.code, 1, run.stderr);
  const result = JSON.parse(run.stdout);
  assert.deepEqual(Object.keys(result), [
    'version',
    'item',
    'itemVersion',
    'sort',
    'standard',
    'ready',
    'findings',
    'wrote',
  ]);
  assert.equal(result.ready, false);
  assert.equal(result.findings[0].name, 'icon-missing');

  const text = await bitakitWith({}, root, 'marketplace', 'check', '--offline');
  assert.equal(text.code, 1);
  assert.match(text.stdout, /icon-missing {2}The item has no icon/);
  assert.match(text.stdout, /Not ready: 5 standard findings remain/);

  const ready = await readyPackage(t);
  const passed = await bitakitWith({}, ready, 'marketplace', 'check', '--offline');
  assert.equal(passed.code, 0, passed.stderr + passed.stdout);
  assert.match(passed.stdout, /Ready: the page meets the standard/);
  assert.equal(
    JSON.parse((await bitakitWith({}, ready, 'marketplace', 'check', '--offline', '--json')).stdout)
      .ready,
    true,
  );
});

test('the README and the CLI reference say of the check what it does', async () => {
  const repository = new URL('../../../', import.meta.url);
  const readme = await readFile(new URL('packages/cli/README.md', repository), 'utf8');
  const reference = await readFile(new URL('apps/docs/content/docs/cli.mdx', repository), 'utf8');
  const levels = [...new Set(Object.values(findingCatalog).map((info) => info.level))];
  assert.deepEqual(levels.sort(), ['error', 'note', 'standard', 'tip']);

  // The README counts and names every level a finding can have.
  const bullet = /^- `check` reads the folder[\s\S]*?(?=\n\n)/m
    .exec(readme)[0]
    .replace(/\s+/g, ' ');
  assert.match(bullet, /answers findings by name on four levels:/);
  for (const level of levels) assert.ok(bullet.includes(`\`${level}\``), level);

  // The reference has one row per level, and every example is a finding of that level.
  const part = (from, to) => reference.slice(reference.indexOf(from), reference.indexOf(to));
  const check = part('### Check the page', '## Publish a plugin package to the marketplace');
  const rows = [...check.matchAll(/^\| `(\w+)` +\| [^|]+\| (.+?) +\|$/gm)].map(
    ([, level, examples]) => [level, [...examples.matchAll(/`([^`]+)`/g)].map(([, name]) => name)],
  );
  assert.deepEqual(
    rows.map(([level]) => level),
    ['error', 'standard', 'tip', 'note'],
  );
  for (const [level, examples] of rows)
    for (const name of examples) assert.equal(findingCatalog[name]?.level, level, name);
  // Errors: only what this command answers. It writes the version into the listing itself, so a
  // typed one that differs is a `listing-invalid` (tested above), never `version-differs`.
  assert.deepEqual(Object.fromEntries(rows).error, ['listing-invalid', 'not-a-plugin']);
  // Nothing shows the list to a reviewer today.
  assert.doesNotMatch(check, /reviewer/);
  assert.match(check, /A draft is never refused for a `standard` finding/);
  // Each generated table stands between its own pair of markers.
  const start = part('### Start the page', '### Take the pictures');
  for (const { begin, end } of Object.values(generatedBlocks))
    assert.ok(start.includes(`\`${begin}\` … \`${end}\``), begin);
});
