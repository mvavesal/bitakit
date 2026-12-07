import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { create } from 'tar';
import {
  completeListing,
  completeStarter,
  packStarter,
  pagePlan,
  publish,
  pullPage,
  readMarketplaceFolder,
  readStarter,
  starterArchiveFiles,
  unpackStarter,
} from '../src/index.mjs';
import { formatPublish } from '../src/publish.mjs';
import { bitakitWith, project } from './helpers.mjs';

const git = (cwd, ...args) => promisify(execFile)('git', args, { cwd });

const key = 'bmk_test_key';
const integrity = 'sha512-' + 'a'.repeat(86) + '==';

/**
 * A marketplace and an npm registry in one local server. `state.onNpm` says which versions npm
 * has, `state.startIssues` what the marketplace finds; `calls` and `puts` record what arrived.
 * `state.page` is its answer about an item's page (without it the marketplace has no item pages,
 * as an older one), `state.desk` an item as its desk shows it and `state.files` the public files
 * of its page.
 */
async function stub(t, state = {}) {
  const calls = [];
  const puts = [];
  const body = async (request) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    return Buffer.concat(chunks);
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://stub');
    const send = (status, value) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(value));
    };
    if (request.method === 'GET' && url.pathname.startsWith('/registry/')) {
      const name = decodeURIComponent(url.pathname.slice('/registry/'.length));
      return state.onNpm?.includes(name)
        ? send(200, { dist: { integrity } })
        : send(404, { error: 'Not found' });
    }
    if (request.method === 'GET' && url.pathname.startsWith('/files/')) {
      const name = decodeURIComponent(url.pathname.slice('/files/'.length));
      const bytes = state.files?.[name];
      if (bytes === undefined)
        return send(404, { error: { code: 'NOT_FOUND', message: 'No file.' } });
      // A page's files answer without the key, as a public address does.
      if (request.headers.authorization) return send(400, {});
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      return response.end(bytes);
    }
    if (request.method === 'PUT') {
      puts.push({
        path: url.pathname,
        type: request.headers['content-type'],
        authorization: request.headers.authorization,
        bytes: await body(request),
      });
      return send(200, {});
    }
    if (request.method !== 'POST' || !url.pathname.startsWith('/api/rpc/')) return send(404, {});
    const operation = url.pathname.slice('/api/rpc/'.length);
    const text = (await body(request)).toString('utf8');
    const input = text ? JSON.parse(text) : undefined;
    calls.push({ operation, input, authorization: request.headers.authorization });
    if (request.headers.authorization !== `Bearer ${key}`)
      return send(401, { error: { code: 'UNAUTHORIZED', message: 'Sign in.' } });
    if (operation === 'publish.overview')
      return send(200, { data: { publisher: { slug: 'acme', name: 'Acme', trust: 'community' } } });
    if (operation === 'publish.uploads.start') {
      if (state.startIssues) return send(200, { data: { issues: state.startIssues } });
      const named = input.files.filter((file) => file.path !== 'listing.json');
      return send(200, {
        data: {
          id: 'upload-1',
          files: named.map((file, index) => ({
            path: file.path,
            // Both shapes the site answers: its own file route, and an address in storage.
            url:
              index % 2
                ? `${origin}/storage/upload-1/${file.path}`
                : `/api/submissions/upload-1/files/${file.path}`,
            headers: { 'content-type': file.path.endsWith('.png') ? 'image/png' : 'text/plain' },
          })),
        },
      });
    }
    if (operation === 'publish.uploads.finish') return send(200, { data: { id: 'draft-1' } });
    if (operation === 'publish.pages.state' && state.page) return send(200, { data: state.page });
    if (operation === 'publish.pages.start' && state.page) {
      if (state.pageIssues) return send(200, { data: { issues: state.pageIssues } });
      return send(200, {
        data: {
          id: 'page-upload-1',
          files: input.files.map((file) => ({
            path: file.path,
            url: `/api/submissions/page-upload-1/files/${file.path}`,
            headers: { 'content-type': 'text/plain' },
          })),
        },
      });
    }
    if (operation === 'publish.pages.finish' && state.page)
      return send(200, { data: { id: 'change-1' } });
    if (operation === 'publish.pages.submit' && state.page)
      return send(200, { data: { status: state.official ? 'approved' : 'submitted' } });
    if (operation === 'publish.items.get' && state.desk) return send(200, { data: state.desk });
    if (operation === 'publish.pages.synced' && state.desk)
      return state.syncedError
        ? send(409, { error: { code: 'CONFLICT', message: state.syncedError } })
        : send(200, { data: {} });
    if (operation === 'publish.submit')
      return state.submitError
        ? send(400, { error: { code: 'BAD_REQUEST', message: state.submitError } })
        : send(200, { data: { status: state.official ? 'approved' : 'submitted' } });
    return send(404, { error: { code: 'NOT_FOUND', message: 'Operation not found.' } });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const env = {
    BITAKIT_MARKETPLACE_URL: origin,
    BITAKIT_MARKETPLACE_TOKEN: key,
    // Never the developer's own keys from bitakit login.
    BITAKIT_CONFIG_DIR: await project({}, t),
    npm_config_registry: `${origin}/registry`,
  };
  return { origin, env, calls, puts, state };
}

const manifest = (extra = {}) => ({
  name: '@acme/price-field',
  version: '1.2.0',
  description: 'A price field with a currency.',
  type: 'module',
  homepage: 'https://example.com/price-field',
  files: ['dist'],
  bitakit: {
    plugin: './plugin',
    id: 'price-field',
    title: 'Price field',
    dependencies: ['content-builder'],
    memberOf: ['knightcms'],
  },
  ...extra,
});
const pluginPackage = (extra = {}) => ({
  'package.json': manifest(),
  'README.md': '# Price field\n',
  'marketplace/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'marketplace/cover.png': 'cover',
  'marketplace/screenshots/02-editor.png': 'two',
  'marketplace/screenshots/01-list.png': 'one',
  'marketplace/videos/tour.mp4': 'video',
  'marketplace/videos/tour.png': 'poster',
  'marketplace/notes.txt': 'not part of the page',
  ...extra,
});
const read = (root, file) => readFile(path.join(root, file), 'utf8');
const published = '@acme/price-field/1.2.0';

test('publish --dry-run prints the listing read from the package and sends nothing', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(pluginPackage(), t);
  const { BITAKIT_MARKETPLACE_TOKEN: _none, ...env } = market.env;
  const run = await bitakitWith(
    { ...env, BITAKIT_MARKETPLACE_TOKEN: undefined },
    root,
    'publish',
    '--dry-run',
    '--json',
  );
  assert.equal(run.code, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  assert.equal(result.ok, true);
  assert.equal(result.type, 'package');
  assert.deepEqual(result.listing, {
    format: 'bitakit.listing@1',
    id: '<publisher>/price-field',
    version: '1.2.0',
    kind: 'bitakit.plugin',
    product: { id: 'knightcms' },
    title: 'Price field',
    summary: 'A price field with a currency.',
    icon: 'icon.svg',
    cover: 'cover.png',
    images: ['screenshots/01-list.png', 'screenshots/02-editor.png'],
    videos: [{ path: 'videos/tour.mp4', poster: 'videos/tour.png' }],
    readme: 'README.md',
    docs: 'https://example.com/price-field',
    needs: { plugins: [{ id: 'content-builder' }], setup: [] },
    artifact: { type: 'npm', name: '@acme/price-field', version: '1.2.0', integrity },
  });
  assert.deepEqual(
    result.files.map((file) => file.path),
    [
      'listing.json',
      'README.md',
      'icon.svg',
      'cover.png',
      'screenshots/01-list.png',
      'screenshots/02-editor.png',
      'videos/tour.mp4',
      'videos/tour.png',
    ],
  );
  assert.deepEqual(result.ignored, ['marketplace/notes.txt']);
  assert.match(result.hints.join('\n'), /first publish asks for the item id/);
  // No key was needed, and the marketplace was never called.
  assert.deepEqual(market.calls, []);
  assert.deepEqual(market.puts, []);
  await assert.rejects(read(root, 'marketplace/listing.json'));
});

test('publish hands a package in as a draft and keeps the item id it proposed', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(pluginPackage(), t);
  const run = await bitakitWith(market.env, root, 'publish');
  assert.equal(run.code, 0, run.stderr + run.stdout);
  assert.match(run.stdout, /acme\/price-field 1\.2\.0 \(npm package\)/);
  assert.match(run.stdout, /Draft saved/);
  assert.ok(run.stdout.includes(`${market.origin}/publish/submissions/draft-1`));
  assert.match(run.stdout, /Wrote \(commit it\):\n {2}- marketplace\/listing\.json/);
  // The key appears nowhere in what is printed.
  assert.ok(!(run.stdout + run.stderr).includes(key));

  assert.deepEqual(
    market.calls.map((call) => call.operation),
    ['publish.overview', 'publish.pages.state', 'publish.uploads.start', 'publish.uploads.finish'],
  );
  // A marketplace without item pages gets the version as before, without a word on the page.
  const start = market.calls[2].input;
  assert.deepEqual(Object.keys(start), ['files']);
  const [listingEntry] = start.files;
  assert.equal(listingEntry.path, 'listing.json');
  const sent = JSON.parse(listingEntry.text);
  assert.equal(sent.id, 'acme/price-field');
  assert.deepEqual(sent.artifact, {
    type: 'npm',
    name: '@acme/price-field',
    version: '1.2.0',
    integrity,
  });
  // Only listing.json carries text; the other files give their path and size.
  assert.deepEqual(
    start.files.slice(1).map((file) => Object.keys(file)),
    start.files.slice(1).map(() => ['path', 'size']),
  );

  // Every named file went where the marketplace said, with its header and without the key.
  assert.deepEqual(market.puts.map((put) => put.path).sort(), [
    '/api/submissions/upload-1/files/README.md',
    '/api/submissions/upload-1/files/cover.png',
    '/api/submissions/upload-1/files/screenshots/02-editor.png',
    '/api/submissions/upload-1/files/videos/tour.png',
    '/storage/upload-1/icon.svg',
    '/storage/upload-1/screenshots/01-list.png',
    '/storage/upload-1/videos/tour.mp4',
  ]);
  assert.ok(market.puts.every((put) => put.authorization === undefined));
  const cover = market.puts.find((put) => put.path.endsWith('cover.png'));
  assert.equal(cover.type, 'image/png');
  assert.equal(cover.bytes.toString(), 'cover');
  // The package's own README is the page's text when marketplace/ has none.
  const readme = market.puts.find((put) => put.path.endsWith('README.md'));
  assert.equal(readme.bytes.toString(), '# Price field\n');

  assert.deepEqual(JSON.parse(await read(root, 'marketplace/listing.json')), {
    id: 'acme/price-field',
  });
});

test('publish --submit hands the draft in; an official publisher is published', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(
    pluginPackage({ 'marketplace/listing.json': { id: 'acme/price-field' } }),
    t,
  );
  const run = await bitakitWith(market.env, root, 'publish', '--submit', '--yes');
  assert.equal(run.code, 0, run.stderr + run.stdout);
  assert.match(run.stdout, /Submitted for review/);
  // The id is in the file, so the publisher is not asked for and nothing is written.
  assert.deepEqual(
    market.calls.map((call) => call.operation),
    ['publish.pages.state', 'publish.uploads.start', 'publish.uploads.finish', 'publish.submit'],
  );
  assert.deepEqual(market.calls[3].input, { id: 'draft-1' });
  assert.doesNotMatch(run.stdout, /Wrote/);

  market.state.official = true;
  const again = await bitakitWith(market.env, root, 'publish', '--submit', '--json');
  const result = JSON.parse(again.stdout);
  assert.equal(result.status, 'approved');
  assert.equal(result.page, `${market.origin}/acme/price-field`);
});

test('publish reports a refused submit and keeps the draft', async (t) => {
  const market = await stub(t, { onNpm: [published], submitError: 'The item needs a cover.' });
  const root = await project(
    pluginPackage({ 'marketplace/listing.json': { id: 'acme/price-field' } }),
    t,
  );
  const run = await bitakitWith(market.env, root, 'publish', '--submit');
  assert.equal(run.code, 1);
  assert.match(run.stdout, /Not submitted:\n {2}- submit: The item needs a cover\./);
  assert.match(run.stdout, /Draft saved/);
});

test('what the developer typed wins for descriptions; a typed fact that differs is an issue', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(
    pluginPackage({
      'marketplace/listing.json': {
        id: 'acme/price',
        title: 'Prices',
        summary: 'Prices in any currency.',
        product: { range: '>=0.3.0' },
        needs: { setup: ['Add a currency.'] },
        cover: 'screenshots/01-list.png',
        contains: [{ id: 'fields', count: 1 }],
      },
      'marketplace/README.md': '# For the marketplace\n',
    }),
    t,
  );
  const run = await bitakitWith(market.env, root, 'publish', '--dry-run', '--json');
  const { listing, files } = JSON.parse(run.stdout);
  assert.equal(listing.id, 'acme/price');
  assert.equal(listing.title, 'Prices');
  assert.equal(listing.summary, 'Prices in any currency.');
  // The typed range joins the product read from bitakit.memberOf.
  assert.deepEqual(listing.product, { id: 'knightcms', range: '>=0.3.0' });
  assert.deepEqual(listing.needs, {
    plugins: [{ id: 'content-builder' }],
    setup: ['Add a currency.'],
  });
  assert.equal(listing.cover, 'screenshots/01-list.png');
  assert.deepEqual(listing.contains, [{ id: 'fields', count: 1 }]);
  // marketplace/README.md is the page's text when it exists; cover.png is no longer named.
  assert.equal(listing.readme, 'README.md');
  assert.ok(!files.some((file) => file.path === 'cover.png'));

  const facts = await project(
    pluginPackage({
      'marketplace/listing.json': { id: 'acme/price', version: '9.9.9', kind: 'acme.theme' },
    }),
    t,
  );
  const refused = await bitakitWith(market.env, facts, 'publish');
  assert.equal(refused.code, 1);
  assert.match(
    refused.stdout,
    /marketplace\/listing\.json: version is "9\.9\.9", but package\.json says "1\.2\.0"/,
  );
  assert.match(refused.stdout, /kind is "acme\.theme", but an npm package is always/);
  assert.deepEqual(market.calls, []);
});

test('publish stops at a package that is not on npm, and can publish it when asked', async (t) => {
  const market = await stub(t, { onNpm: [] });
  const root = await project(pluginPackage(), t);
  const run = await bitakitWith(market.env, root, 'publish');
  assert.equal(run.code, 1);
  assert.match(run.stdout, /@acme\/price-field@1\.2\.0 is not on npm\. Publish it there first/);
  assert.deepEqual(market.calls, []);

  // In a terminal the command offers to run the package manager's publish.
  const asked = [];
  const commands = [];
  const result = await publish({
    cwd: root,
    env: market.env,
    wait: async () => {},
    prompt: {
      confirm: async (question) => {
        asked.push(question);
        return /npm publish/.test(question);
      },
      text: async (_question, fallback) => fallback,
    },
    run: async (command, args, cwd) => {
      commands.push([command, ...args, cwd]);
      market.state.onNpm = [published];
    },
  });
  assert.deepEqual(commands, [['npm', 'publish', root]]);
  assert.equal(result.ok, true);
  assert.equal(result.status, 'draft');
  assert.match(asked[0], /is not on npm yet\. Run "npm publish" now\?/);
  // The second question is whether to submit; "no" leaves a draft.
  assert.match(asked[1], /Submit acme\/price-field 1\.2\.0 for review now\?/);

  // Declining leaves everything as it was.
  market.state.onNpm = [];
  const declined = await publish({
    cwd: root,
    env: market.env,
    prompt: { confirm: async () => false, text: async (_question, fallback) => fallback },
    run: async () => assert.fail('nothing runs after a no'),
  });
  assert.equal(declined.ok, false);
  assert.match(declined.issues[0].message, /is not on npm/);
});

test('the item id asked in a terminal is checked and kept once the marketplace takes it', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(pluginPackage(), t);
  const prompt = (answer) => ({ confirm: async () => false, text: async () => answer });
  await assert.rejects(
    publish({ cwd: root, env: market.env, prompt: prompt('Price Field') }),
    /"Price Field" is not an item id\. Use "<publisher>\/<slug>"/,
  );
  await assert.rejects(read(root, 'marketplace/listing.json'));

  // What the marketplace refuses is shown, and the id is not written.
  market.state.startIssues = [
    { source: 'listing.json', message: 'New items of this publisher start with "acme/".' },
  ];
  const refused = await publish({ cwd: root, env: market.env, prompt: prompt('other/price') });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.issues, market.state.startIssues);
  await assert.rejects(read(root, 'marketplace/listing.json'));

  market.state.startIssues = undefined;
  const taken = await publish({ cwd: root, env: market.env, prompt: prompt('acme/prices') });
  assert.equal(taken.item, 'acme/prices');
  assert.deepEqual(taken.wrote, ['marketplace/listing.json']);
  assert.deepEqual(JSON.parse(await read(root, 'marketplace/listing.json')), { id: 'acme/prices' });
});

test('a complete version folder is handed in as it is', async (t) => {
  const market = await stub(t);
  const listing = `{
  "format": "bitakit.listing@1",
  "id": "acme/shop-returns",
  "version": "1.0.0",
  "kind": "knightcms.template",
  "product": { "id": "knightcms" },
  "title": "Shop returns",
  "summary": "Return requests for a shop.",
  "readme": "README.md",
  "cover": "pictures/cover.png",
  "artifact": { "type": "file", "path": "shop-returns.json", "format": "knightcms.template@1", "sha256": "${'0'.repeat(64)}" }
}
`;
  const root = await project(
    {
      'shop-returns-1.0.0/listing.json': listing,
      'shop-returns-1.0.0/README.md': '# Shop returns\n',
      'shop-returns-1.0.0/pictures/cover.png': 'cover',
      'shop-returns-1.0.0/shop-returns.json': '{}',
      'shop-returns-1.0.0/unlisted.txt': 'stays here',
    },
    t,
  );
  const run = await bitakitWith(market.env, root, 'publish', 'shop-returns-1.0.0', '--json');
  assert.equal(run.code, 0, run.stderr + run.stdout);
  const result = JSON.parse(run.stdout);
  assert.equal(result.type, 'folder');
  assert.equal(result.draft.preview, `${market.origin}/publish/submissions/draft-1`);
  // The text goes as the publisher wrote it, and only the files it names are offered.
  const start = market.calls.find((call) => call.operation === 'publish.uploads.start').input;
  assert.equal(start.files[0].text, listing);
  assert.deepEqual(
    start.files.map((file) => file.path),
    ['listing.json', 'README.md', 'pictures/cover.png', 'shop-returns.json'],
  );
  assert.equal(market.puts.length, 3);

  // A named file that is missing is said here, before anything is sent.
  const broken = await project(
    { 'v/listing.json': listing, 'v/README.md': '# Shop returns\n', 'v/shop-returns.json': '{}' },
    t,
  );
  const before = market.calls.length;
  const missing = await bitakitWith(market.env, broken, 'publish', 'v');
  assert.equal(missing.code, 1);
  assert.match(missing.stdout, /listing\.json names pictures\/cover\.png, but the folder has no/);
  assert.equal(market.calls.length, before);
});

test('publish explains a missing key, a refused key and an unsafe address', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const root = await project(
    pluginPackage({ 'marketplace/listing.json': { id: 'acme/price-field' } }),
    t,
  );
  const none = await bitakitWith(
    { ...market.env, BITAKIT_MARKETPLACE_TOKEN: undefined },
    root,
    'publish',
  );
  assert.equal(none.code, 1);
  assert.match(
    none.stderr,
    /No publisher key for http.*run bitakit login.*set BITAKIT_MARKETPLACE_TOKEN/,
  );

  const wrong = await bitakitWith(
    { ...market.env, BITAKIT_MARKETPLACE_TOKEN: 'bmk_revoked' },
    root,
    'publish',
    '--json',
  );
  assert.equal(wrong.code, 1);
  const { ok, error } = JSON.parse(wrong.stdout);
  assert.equal(ok, false);
  assert.match(error.message, /refused the publisher key/);
  assert.ok(!wrong.stdout.includes('bmk_revoked'));

  // The key never travels over plain http to another machine.
  const unsafe = await bitakitWith(
    market.env,
    root,
    'publish',
    '--marketplace',
    'http://marketplace.example.com',
  );
  assert.equal(unsafe.code, 1);
  assert.match(unsafe.stderr, /Use an https:\/\/ marketplace address/);

  const app = await project({ 'package.json': { name: 'app', dependencies: { next: '16' } } }, t);
  // An app is never handed in by accident: it says how it would become a starter.
  const outside = await bitakitWith(market.env, app, 'publish');
  assert.equal(outside.code, 1);
  assert.match(outside.stderr, /is an app, not a plugin package.*bitakit publish --starter/);
});

test('completeListing and the folder conventions, without a package on disk', async (t) => {
  const root = await project(
    {
      'package.json': manifest(),
      'marketplace/icon.png': 'png',
      'marketplace/icon.svg': 'svg',
      'marketplace/videos/tour.mp4': 'video',
      'marketplace/videos/other.png': 'no video has this name',
    },
    t,
  );
  const folder = await readMarketplaceFolder(root);
  // svg comes first; a second icon is said, not an error.
  assert.equal(folder.media.icon, 'icon.svg');
  assert.match(folder.hints.join('\n'), /Several icon pictures \(icon\.svg, icon\.png\)/);
  assert.match(folder.hints.join('\n'), /No cover/);
  assert.match(folder.hints.join('\n'), /No README\.md/);
  assert.deepEqual(folder.media.videos, [{ path: 'videos/tour.mp4' }]);
  assert.deepEqual(folder.ignored, ['icon.png', 'videos/other.png']);

  const complete = (changes, typed = {}) =>
    completeListing({
      typed,
      manifest: manifest(changes),
      metadata: manifest(changes).bitakit,
      pluginId: 'price-field',
      media: { images: [], videos: [] },
      id: 'acme/price-field',
      integrity,
    });
  // No memberOf: the item is for every BitaKit app. No title: the plugin id in words.
  const plain = complete({ bitakit: { plugin: './plugin' }, homepage: 'http://insecure.test' });
  assert.deepEqual(plain.issues, []);
  assert.deepEqual(plain.listing.product, { id: '*' });
  assert.equal(plain.listing.title, 'Price field');
  assert.equal(plain.listing.docs, undefined);
  assert.equal(plain.listing.needs, undefined);

  const several = complete({ bitakit: { plugin: './plugin', memberOf: ['knightcms', 'shop'] } });
  assert.match(several.issues[0].message, /names several products \(knightcms, shop\)/);
  assert.deepEqual(
    complete(
      { bitakit: { plugin: './plugin', memberOf: ['knightcms', 'shop'] } },
      { product: { id: 'shop' } },
    ).issues,
    [],
  );

  const bad = complete({ private: true, version: '1.2', description: '' });
  assert.deepEqual(
    bad.issues.map((issue) => issue.message.split(/[:;]/)[0]),
    ['"private"', '"version" "1.2" is not a semver version.', 'Add a "description"'],
  );
  // A typed artifact that names this package is fine; another one is not.
  assert.deepEqual(
    complete({}, { artifact: { type: 'npm', name: '@acme/price-field' } }).issues,
    [],
  );
  assert.match(
    complete({}, { artifact: { type: 'npm', name: '@acme/other' } }).issues[0].message,
    /artifact differs from this package/,
  );
});

const withId = (extra = {}) =>
  pluginPackage({ 'marketplace/listing.json': { id: 'acme/price-field' }, ...extra });
const operations = (market, from = 0) => market.calls.slice(from).map((call) => call.operation);

test('a new version says what it means for the page of its item', async (t) => {
  const market = await stub(t, {
    onNpm: [published],
    page: { exists: false, origin: null, digest: null, revision: null, pending: false },
  });
  const root = await project(withId(), t);

  // A new item: the version brings its page, with the folder's mark.
  const first = await bitakitWith(market.env, root, 'publish', '--json');
  assert.equal(first.code, 0, first.stderr + first.stdout);
  assert.equal(JSON.parse(first.stdout).change, 'version');
  assert.deepEqual(market.calls[0].input, { id: 'acme/price-field', version: '1.2.0' });
  const { page } = market.calls.find((call) => call.operation === 'publish.uploads.start').input;
  assert.equal(page.mode, 'folder');
  assert.match(page.digest, /^[0-9a-f]{64}$/);

  // The page was edited on the website and the folder is as it was: the website's page stays.
  const edited = { exists: true, origin: 'site', revision: 'page-1', pending: false };
  market.state.page = { ...edited, digest: page.digest, versionPublished: false };
  let before = market.calls.length;
  const kept = await bitakitWith(market.env, root, 'publish', '--json');
  const keptResult = JSON.parse(kept.stdout);
  assert.deepEqual(market.calls[before + 1].input.page, { mode: 'keep' });
  assert.match(keptResult.hints.join('\n'), /edited on the website and stays.*marketplace pull/);

  // Both changed: nobody decides for the publisher outside a terminal.
  market.state.page = { ...edited, digest: 'another-folder', versionPublished: false };
  before = market.calls.length;
  const asked = await bitakitWith(market.env, root, 'publish');
  assert.equal(asked.code, 1);
  assert.match(asked.stdout, /page: The page of acme\/price-field was edited on the website/);
  assert.match(asked.stdout, /--page folder .* or --page site/);
  assert.deepEqual(operations(market, before), ['publish.pages.state']);

  const folder = await bitakitWith(market.env, root, 'publish', '--page', 'folder', '--json');
  assert.equal(folder.code, 0, folder.stderr + folder.stdout);
  assert.deepEqual(market.calls.at(-2).input.page, { mode: 'folder', digest: page.digest });
  const site = await bitakitWith(market.env, root, 'publish', '--page', 'site', '--json');
  assert.deepEqual(market.calls.at(-2).input.page, { mode: 'keep' });
  assert.equal(JSON.parse(site.stdout).ok, true);

  // In a terminal the question is asked, and "no" keeps the website's page.
  const answers = [];
  const result = await publish({
    cwd: root,
    env: market.env,
    prompt: {
      text: async (_question, fallback) => fallback,
      confirm: async (question) => {
        answers.push(question);
        return false;
      },
    },
  });
  assert.match(answers[0], /Replace the website's page with the folder's\?/);
  assert.deepEqual(market.calls.at(-2).input.page, { mode: 'keep' });
  assert.equal(result.status, 'draft');

  const wrong = await bitakitWith(market.env, root, 'publish', '--page', 'both');
  assert.notEqual(wrong.code, 0);
  assert.match(wrong.stderr, /--page takes "folder" or "site"/);
});

test('a published version hands in only the changed page of its item', async (t) => {
  const market = await stub(t, {
    onNpm: [published],
    page: {
      exists: true,
      origin: 'folder',
      digest: 'the-folder-before',
      revision: null,
      pending: false,
      versionPublished: true,
    },
  });
  const root = await project(withId(), t);
  const run = await bitakitWith(market.env, root, 'publish', '--yes');
  assert.equal(run.code, 0, run.stderr + run.stdout);
  assert.match(run.stdout, /The page's files:/);
  assert.match(run.stdout, /Page change saved as a draft/);
  assert.ok(run.stdout.includes(`${market.origin}/publish/pages/change-1`));
  assert.deepEqual(operations(market), [
    'publish.pages.state',
    'publish.pages.start',
    'publish.pages.finish',
  ]);
  const start = market.calls[1].input;
  assert.equal(start.origin, 'folder');
  assert.match(start.digest, /^[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(start.text), {
    format: 'bitakit.page@1',
    id: 'acme/price-field',
    title: 'Price field',
    summary: 'A price field with a currency.',
    icon: 'icon.svg',
    cover: 'cover.png',
    images: ['screenshots/01-list.png', 'screenshots/02-editor.png'],
    videos: [{ path: 'videos/tour.mp4', poster: 'videos/tour.png' }],
    readme: 'README.md',
    docs: 'https://example.com/price-field',
  });
  // The page's files, never the listing: a published version does not change.
  assert.deepEqual(
    start.files.map((file) => file.path),
    [
      'README.md',
      'icon.svg',
      'cover.png',
      'screenshots/01-list.png',
      'screenshots/02-editor.png',
      'videos/tour.mp4',
      'videos/tour.png',
    ],
  );
  assert.equal(market.puts.length, 7);
  assert.ok(market.puts.every((put) => put.authorization === undefined));

  // --submit hands the change in; an official publisher's page is shown at once.
  market.state.official = true;
  const submitted = await bitakitWith(market.env, root, 'publish', '--submit', '--json');
  const result = JSON.parse(submitted.stdout);
  assert.equal(result.change, 'page');
  assert.equal(result.status, 'approved');
  assert.equal(result.page, `${market.origin}/acme/price-field`);
  assert.deepEqual(market.calls.at(-1), {
    operation: 'publish.pages.submit',
    input: { id: 'change-1' },
    authorization: `Bearer ${key}`,
  });

  // What the marketplace refuses is said like a version's issues.
  market.state.pageIssues = [{ source: 'page.json', message: 'A page change waits for review.' }];
  const refused = await bitakitWith(market.env, root, 'publish');
  assert.equal(refused.code, 1);
  assert.match(refused.stdout, /To fix:\n {2}- page\.json: A page change waits for review\./);
  market.state.pageIssues = undefined;

  // The folder's page is the one shown: nothing is handed in, and that is no failure.
  market.state.page = { ...market.state.page, digest: start.digest };
  const before = market.calls.length;
  const same = await bitakitWith(market.env, root, 'publish', '--submit');
  assert.equal(same.code, 0, same.stderr + same.stdout);
  assert.match(same.stdout, /Nothing to hand in: acme\/price-field 1\.2\.0 is published/);
  assert.deepEqual(operations(market, before), ['publish.pages.state']);

  // Edited on the website since: it stays, and pull is how the folder gets it.
  market.state.page = { ...market.state.page, origin: 'site' };
  const edited = await bitakitWith(market.env, root, 'publish', '--json');
  const editedResult = JSON.parse(edited.stdout);
  assert.equal(editedResult.change, 'none');
  assert.match(editedResult.hints.join('\n'), /stays as it is there.*bitakit marketplace pull/);
});

test('pagePlan: who decides what an item page becomes', () => {
  const state = (extra) => ({ exists: true, origin: 'folder', digest: 'a', ...extra });
  const plan = (extra, digest = 'a', choice) => pagePlan({ state: state(extra), digest, choice });
  const fromFolder = { mode: 'folder', digest: 'a' };

  assert.deepEqual(pagePlan({ state: { exists: false }, digest: 'a' }), {
    action: 'version',
    page: fromFolder,
    edited: false,
  });
  // A new version brings the folder's page unless the website's was edited.
  assert.deepEqual(plan({}).page, fromFolder);
  assert.deepEqual(plan({}, 'b').page, { mode: 'folder', digest: 'b' });
  assert.deepEqual(plan({ origin: 'site' }).page, { mode: 'keep' });
  assert.equal(plan({ origin: 'site' }, 'b').action, 'ask');
  assert.deepEqual(plan({ origin: 'site' }, 'b', 'folder').page, { mode: 'folder', digest: 'b' });
  assert.deepEqual(plan({ origin: 'site' }, 'b', 'site').page, { mode: 'keep' });
  // A folder without a known mark counts as changed.
  assert.equal(plan({ origin: 'site', digest: null }).action, 'ask');

  // A published version: only the page can change.
  const done = { versionPublished: true };
  assert.equal(plan(done).action, 'none');
  assert.equal(plan(done, 'b').action, 'page');
  assert.equal(plan({ ...done, digest: null }).action, 'page');
  assert.equal(plan({ ...done, origin: 'site' }).action, 'none');
  assert.equal(plan({ ...done, origin: 'site' }, 'b').action, 'ask');
  assert.equal(plan({ ...done, origin: 'site' }, 'b', 'site').action, 'none');
  assert.equal(plan({ ...done, origin: 'site' }, 'b', 'folder').action, 'page');
  // --page folder takes the website's edits back even when the folder did not change.
  assert.equal(plan({ ...done, origin: 'site' }, 'a', 'folder').action, 'page');
  assert.equal(plan(done, 'a', 'folder').action, 'none');
});

test('marketplace pull writes the page shown on the marketplace into the folder', async (t) => {
  const files = {
    'acme/price-field/1.2.0/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'acme/price-field/1.2.0/pictures/wide.png': 'a new cover',
    'acme/price-field/1.2.0/screenshots/01-list.png': 'one',
    'acme/price-field/1.2.0/screenshots/02-editor.png': 'two',
    'acme/price-field/1.2.0/pictures/added on the site.png': 'three',
    'acme/price-field/1.2.0/videos/tour.mp4': 'video',
  };
  const market = await stub(t, {
    onNpm: [published],
    files,
    desk: {
      id: 'acme/price-field',
      latest: '1.2.0',
      revision: 'page-7',
      origin: 'site',
      readme: '# Price field\n\nEdited on the website.\n',
      page: {
        format: 'bitakit.page@1',
        id: 'acme/price-field',
        title: 'Price field, with currencies',
        summary: 'A price field with a currency.',
        icon: 'icon.svg',
        cover: 'pictures/wide.png',
        // The editor moved the second picture first and added one between the two.
        images: [
          'screenshots/02-editor.png',
          'pictures/added on the site.png',
          'screenshots/01-list.png',
        ],
        videos: [{ path: 'videos/tour.mp4' }],
        readme: 'README.md',
        docs: 'https://example.com/price-field',
      },
    },
  });
  const root = await project(withId(), t);

  // Outside a terminal nothing is removed, and then nothing is written at all.
  const careful = await bitakitWith(market.env, root, 'marketplace', 'pull', '--json');
  assert.equal(careful.code, 1);
  const plan = JSON.parse(careful.stdout);
  assert.equal(plan.applied, false);
  assert.deepEqual(plan.remove, [
    'marketplace/screenshots/01-list.png',
    'marketplace/screenshots/02-editor.png',
    'marketplace/videos/tour.png',
  ]);
  assert.match(plan.issues[0].message, /Nothing was written: run again with --yes/);
  assert.equal(await read(root, 'marketplace/cover.png'), 'cover');
  assert.equal(await read(root, 'marketplace/screenshots/01-list.png'), 'one');

  const dry = await bitakitWith(market.env, root, 'marketplace', 'pull', '--dry-run');
  assert.equal(dry.code, 0, dry.stderr + dry.stdout);
  assert.match(dry.stdout, /Would write:/);
  assert.match(dry.stdout, /Nothing was written \(--dry-run\)/);

  const run = await bitakitWith(market.env, root, 'marketplace', 'pull', '--yes', '--json');
  assert.equal(run.code, 0, run.stderr + run.stdout);
  const result = JSON.parse(run.stdout);
  assert.equal(result.synced, true);
  assert.deepEqual(result.differs, []);
  assert.deepEqual(result.write, [
    'marketplace/cover.png',
    'marketplace/screenshots/01-editor.png',
    'marketplace/screenshots/02-added on the site.png',
    'marketplace/screenshots/03-list.png',
    'marketplace/README.md',
    'marketplace/listing.json',
  ]);
  // Pictures are named so that file-name order is the page's order.
  assert.equal(await read(root, 'marketplace/screenshots/01-editor.png'), 'two');
  assert.equal(await read(root, 'marketplace/screenshots/02-added on the site.png'), 'three');
  assert.equal(await read(root, 'marketplace/screenshots/03-list.png'), 'one');
  await assert.rejects(read(root, 'marketplace/screenshots/01-list.png'));
  await assert.rejects(read(root, 'marketplace/screenshots/02-editor.png'));
  await assert.rejects(read(root, 'marketplace/videos/tour.png'));
  assert.equal(await read(root, 'marketplace/cover.png'), 'a new cover');
  assert.equal(await read(root, 'marketplace/videos/tour.mp4'), 'video');
  // The text goes to the folder's own README; the package's stays as it was.
  assert.match(await read(root, 'marketplace/README.md'), /Edited on the website/);
  assert.equal(await read(root, 'README.md'), '# Price field\n');
  // Only what the package does not say itself is typed.
  assert.deepEqual(JSON.parse(await read(root, 'marketplace/listing.json')), {
    id: 'acme/price-field',
    title: 'Price field, with currencies',
  });

  // The marketplace learns the folder's mark for the page it showed.
  const synced = market.calls.at(-1);
  assert.equal(synced.operation, 'publish.pages.synced');
  assert.equal(synced.input.id, 'acme/price-field');
  assert.equal(synced.input.revision, 'page-7');
  // It is the mark the next publish computes: the folder counts as unchanged.
  market.state.page = {
    exists: true,
    origin: 'folder',
    digest: synced.input.digest,
    revision: 'page-7',
    pending: false,
    versionPublished: true,
  };
  const next = await bitakitWith(market.env, root, 'publish', '--json');
  assert.equal(JSON.parse(next.stdout).change, 'none');

  // A second pull has nothing to do.
  const again = await bitakitWith(market.env, root, 'marketplace', 'pull');
  assert.equal(again.code, 0, again.stderr + again.stdout);
  assert.match(again.stdout, /marketplace\/ already holds the page/);
});

test('marketplace pull says what it cannot do', async (t) => {
  const market = await stub(t, {
    onNpm: [published],
    desk: {
      id: 'acme/price-field',
      latest: '1.2.0',
      revision: null,
      readme: null,
      page: {
        format: 'bitakit.page@1',
        id: 'acme/price-field',
        title: 'Price field',
        summary: 'A price field with a currency.',
        images: [],
        videos: [],
      },
    },
  });
  // Without an item id there is no page to pull yet.
  const fresh = await project(pluginPackage(), t);
  const none = await bitakitWith(market.env, fresh, 'marketplace', 'pull');
  assert.notEqual(none.code, 0);
  assert.match(none.stderr, /has no "id" yet/);

  // Typed pictures are the developer's own order; pull does not rewrite them.
  const typed = await project(
    withId({
      'marketplace/listing.json': { id: 'acme/price-field', images: ['screenshots/01-list.png'] },
    }),
    t,
  );
  const refused = await bitakitWith(market.env, typed, 'marketplace', 'pull');
  assert.match(refused.stderr, /sets "images" itself/);

  // A page without text or link cannot be said by a package that has a README and a homepage.
  const root = await project(withId(), t);
  const result = await pullPage({ cwd: root, env: market.env, yes: true });
  assert.equal(result.synced, false);
  assert.deepEqual(result.differs, ['Documentation link', 'Text']);
  assert.ok(!operations(market).includes('publish.pages.synced'));

  // An older marketplace has no item pages.
  market.state.desk = undefined;
  const old = await bitakitWith(market.env, root, 'marketplace', 'pull', '--json');
  assert.equal(old.code, 1);
  assert.match(JSON.parse(old.stdout).error.message, /has no item pages yet/);
});

/** A map of files without the entries set to `undefined`, which take a default file out. */
const withoutUndefined = (files) =>
  Object.fromEntries(Object.entries(files).filter(([, content]) => content !== undefined));

/** An app as a developer has it: Git-ignored secrets and installs, a page folder, one link. */
async function starterApp(t, extra = {}) {
  const root = await project(
    withoutUndefined({
      'package.json': {
        name: 'storefront',
        version: '1.2.0',
        private: true,
        description: 'A shop front for KnightCMS.',
        homepage: 'https://example.com/storefront',
        dependencies: { next: '16.0.0' },
      },
      '.gitignore': 'node_modules/\n.next/\n.env*\n',
      '.env.example': '# The address of your KnightCMS site\nKNIGHTCMS_URL=\n',
      '.env.local': 'KNIGHTCMS_URL=https://secret.example\n',
      'README.md': '# Storefront\n',
      'src/app/page.tsx': 'export default function Page() {}\n',
      'src/@types/shop.d.ts': 'export type Shop = { name: string };\n',
      'node_modules/next/index.js': 'module.exports = {};\n',
      '.next/cache/data': 'built',
      'marketplace/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'marketplace/screenshots/01-home.png': 'home',
      ...extra,
    }),
    t,
  );
  await symlink('README.md', path.join(root, 'ABOUT.md'));
  await git(root, 'init', '-q');
  return root;
}
const archivePaths = [
  '.env.example',
  '.gitignore',
  'README.md',
  'package.json',
  'src/@types/shop.d.ts',
  'src/app/page.tsx',
];

test('an app is handed in as a starter: the files Git tracks, packed into one archive', async (t) => {
  const market = await stub(t);
  const root = await starterApp(t);

  // An app is not handed in by accident: outside a terminal it takes --starter the first time.
  await assert.rejects(
    publish({ cwd: root, dryRun: true, env: market.env }),
    /is an app, not a plugin package.*bitakit publish --starter/,
  );
  const asked = [];
  await assert.rejects(
    publish({
      cwd: root,
      dryRun: true,
      env: market.env,
      prompt: { confirm: async (question) => (asked.push(question), false) },
    }),
    /bitakit publish --starter/,
  );
  assert.match(asked[0], /Hand it in as a Starter/);

  // A dry run packs and lists every file, and sends nothing.
  const dry = await publish({ cwd: root, dryRun: true, starter: true, env: market.env });
  assert.equal(dry.ok, true, JSON.stringify(dry.issues));
  assert.equal(dry.type, 'starter');
  assert.deepEqual(
    dry.archive.files.map((file) => file.path),
    archivePaths,
  );
  assert.deepEqual(dry.archive.leftOut, [
    'ABOUT.md (a symbolic link)',
    "marketplace/ (the item's page)",
  ]);
  assert.match(dry.hints.join('\n'), /Left out a symbolic link \(ABOUT\.md\)/);
  assert.deepEqual(
    { ...dry.listing, artifact: { ...dry.listing.artifact, sha256: '' } },
    {
      format: 'bitakit.listing@1',
      id: '<publisher>/storefront',
      version: '1.2.0',
      kind: 'bitakit.starter',
      product: { id: '*' },
      title: 'Storefront',
      summary: 'A shop front for KnightCMS.',
      icon: 'icon.svg',
      images: ['screenshots/01-home.png'],
      readme: 'README.md',
      docs: 'https://example.com/storefront',
      artifact: {
        type: 'file',
        path: 'storefront-1.2.0.tgz',
        format: 'bitakit.starter@1',
        sha256: '',
      },
    },
  );
  assert.match(dry.listing.artifact.sha256, /^[a-f0-9]{64}$/);
  assert.equal(market.calls.length, 0);
  await assert.rejects(readFile(path.join(root, 'marketplace/listing.json')), { code: 'ENOENT' });

  // The hand-in: the listing, the page's files and the archive, whose bytes match its hash.
  const result = await publish({ cwd: root, starter: true, env: market.env });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.equal(result.item, 'acme/storefront');
  assert.equal(result.listing.artifact.sha256, dry.listing.artifact.sha256);
  const start = market.calls.find((call) => call.operation === 'publish.uploads.start').input;
  assert.deepEqual(
    start.files.map((file) => file.path),
    ['listing.json', 'README.md', 'icon.svg', 'screenshots/01-home.png', 'storefront-1.2.0.tgz'],
  );
  const sent = market.puts.find((put) => put.path.endsWith('storefront-1.2.0.tgz'));
  assert.equal(
    createHash('sha256').update(sent.bytes).digest('hex'),
    result.listing.artifact.sha256,
  );
  assert.equal(sent.authorization, undefined);

  // The archive unpacks to the app without its secrets, installs, build output and page.
  const archive = path.join(await project({}, t), 'starter.tgz');
  await writeFile(archive, sent.bytes);
  const target = await project({}, t);
  assert.deepEqual(
    (await unpackStarter(archive, target)).map((file) => file.path).sort(),
    archivePaths,
  );
  assert.deepEqual((await readdir(target)).sort(), [
    '.env.example',
    '.gitignore',
    'README.md',
    'package.json',
    'src',
  ]);
  assert.equal(
    await read(target, 'src/@types/shop.d.ts'),
    'export type Shop = { name: string };\n',
  );

  // The folder remembers what it is, so the team and the CI job publish the same item.
  assert.deepEqual(result.wrote, ['marketplace/listing.json']);
  assert.deepEqual(JSON.parse(await read(root, 'marketplace/listing.json')), {
    id: 'acme/storefront',
    kind: 'bitakit.starter',
  });
  const again = await publish({ cwd: root, env: market.env });
  assert.equal(again.ok, true, JSON.stringify(again.issues));
  assert.deepEqual(again.wrote, []);
  // The packed archive is gone once the command ends.
  const text = formatPublish(again).join('\n');
  assert.match(text, /acme\/storefront 1\.2\.0 \(starter\)/);
  assert.match(text, /The archive holds 6 files/);
});

test('a starter needs Git, a version and a description; --starter fits only an app', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  // Without a repository there is no list of what belongs to the app.
  const loose = await project(
    { 'package.json': { name: 'loose', version: '1.0.0', description: 'An app.' } },
    t,
  );
  await assert.rejects(
    publish({ cwd: loose, dryRun: true, starter: true, env: market.env }),
    /A starter holds the files Git tracks.*git init/,
  );

  const bare = await starterApp(t, {
    'package.json': { name: 'bare', private: true },
    'marketplace/listing.json': { kind: 'bitakit.starter', artifact: { type: 'file' } },
  });
  const result = await publish({ cwd: bare, dryRun: true, env: market.env });
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.issues.map((issue) => [issue.source, issue.message.split(':')[0]]),
    [
      ['package.json', 'Add a "version", such as "1.0.0"'],
      ['marketplace/listing.json', 'Remove "artifact"'],
      ['package.json', 'Add a "description"'],
    ],
  );

  const plugin = await project(pluginPackage(), t);
  await assert.rejects(
    publish({ cwd: plugin, dryRun: true, starter: true, env: market.env }),
    /--starter hands in an app; this folder is a plugin package/,
  );
});

test('completeStarter: the app gives the facts, the folder the description', () => {
  const media = { images: [], videos: [] };
  const app = { name: '@acme/storefront', version: '2.0.0-beta.1', description: 'A shop.' };
  const { listing, issues } = completeStarter({
    typed: {
      id: 'acme/shop',
      kind: 'bitakit.starter',
      product: { id: 'knightcms', range: '>=0.3 <1' },
      title: 'Shop front',
      needs: { setup: ['Create a read key in KnightCMS.'] },
    },
    manifest: app,
    name: app.name,
    media,
    archive: { sha256: 'c'.repeat(64) },
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(listing, {
    format: 'bitakit.listing@1',
    id: 'acme/shop',
    version: '2.0.0-beta.1',
    kind: 'bitakit.starter',
    product: { id: 'knightcms', range: '>=0.3 <1' },
    title: 'Shop front',
    summary: 'A shop.',
    needs: { setup: ['Create a read key in KnightCMS.'] },
    artifact: {
      type: 'file',
      path: 'shop-2.0.0-beta.1.tgz',
      format: 'bitakit.starter@1',
      sha256: 'c'.repeat(64),
    },
  });
  // Another kind, a typed version that differs and a hand-written artifact are issues.
  const wrong = completeStarter({
    typed: { kind: 'bitakit.plugin', version: '1.0.0' },
    manifest: app,
    name: app.name,
    media,
    id: 'acme/storefront',
  });
  assert.deepEqual(
    wrong.issues.map((issue) => issue.message.split(',')[0]),
    ['version is "1.0.0"', 'kind is "bitakit.plugin"'],
  );
});

test('a starter archive holds only what belongs, and one that does not is refused', async (t) => {
  const root = await starterApp(t);
  const { files, leftOut } = await starterArchiveFiles(root, { pageFolder: 'marketplace' });
  assert.deepEqual(
    files.map((file) => file.path),
    archivePaths,
  );
  // `.env.example` ships although `.gitignore` covers `.env*`; `.env.local` never does.
  assert.ok(!leftOut.some((entry) => entry.path === '.env.local'));
  // A tracked environment file is still left out, and said.
  await writeFile(path.join(root, '.env.production'), 'KEY=1\n');
  await git(root, 'add', '-f', '.env.production');
  const tracked = await starterArchiveFiles(root, { pageFolder: 'marketplace' });
  assert.deepEqual(
    tracked.leftOut.filter((entry) => entry.reason === 'an environment file'),
    [{ path: '.env.production', reason: 'an environment file' }],
  );

  const folder = await project({}, t);
  const archive = path.join(folder, 'a.tgz');
  const packed = await packStarter(root, files, archive);
  assert.match(packed.sha256, /^[a-f0-9]{64}$/);
  // The same files give the same archive.
  const second = await packStarter(root, files, path.join(folder, 'b.tgz'));
  assert.equal(second.sha256, packed.sha256);
  assert.deepEqual(
    (await readStarter(archive)).map((file) => file.path),
    archivePaths,
  );

  // Archives a starter never is: a link, a secret, installs, a path that leaves, no package.json.
  const refused = async (name, entries, pattern) => {
    const source = await project(entries, t);
    if (name === 'link') await symlink('/etc/hosts', path.join(source, 'hosts'));
    const file = path.join(folder, `${name}.tgz`);
    await create(
      { file, cwd: source, gzip: true },
      name === 'link' ? ['package.json', 'hosts'] : Object.keys(entries),
    );
    const target = path.join(folder, `out-${name}`);
    await mkdir(target);
    await assert.rejects(unpackStarter(file, target), pattern);
    // Nothing is written when the archive is refused.
    assert.deepEqual(await readdir(target), []);
  };
  await refused('link', { 'package.json': {} }, /hosts is a SymbolicLink/);
  await refused('secret', { 'package.json': {}, '.env': 'A=1' }, /holds \.env \(an environment/);
  await refused(
    'installs',
    { 'package.json': {}, 'node_modules/x/index.js': '' },
    /node_modules\/x\/index\.js \(installed dependencies\)/,
  );
  await refused('empty', { 'README.md': '# No app\n' }, /no package\.json at its root/);
  await writeFile(path.join(folder, 'text.tgz'), 'not an archive');
  await assert.rejects(readStarter(path.join(folder, 'text.tgz')), /not a starter archive/);
});

test("marketplace pull writes a starter's page into its app, and only there", async (t) => {
  const market = await stub(t, {
    desk: {
      id: 'acme/storefront',
      latest: '1.2.0',
      revision: 'page-3',
      readme: '# Storefront\n\nEdited on the website.\n',
      page: {
        format: 'bitakit.page@1',
        id: 'acme/storefront',
        title: 'Storefront for shops',
        summary: 'A shop front for KnightCMS.',
        readme: 'README.md',
        docs: 'https://example.com/storefront',
        images: [],
        videos: [],
      },
    },
  });
  // An app that was never handed in as a starter has no page to pull.
  const plain = await starterApp(t);
  await assert.rejects(
    pullPage({ cwd: plain, env: market.env }),
    /inside a plugin package .* or an app handed in as a starter/,
  );

  const root = await starterApp(t, {
    'marketplace/listing.json': { id: 'acme/storefront', kind: 'bitakit.starter' },
    'marketplace/icon.svg': undefined,
    'marketplace/screenshots/01-home.png': undefined,
  });
  const result = await pullPage({ cwd: root, yes: true, env: market.env });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.deepEqual(result.write, ['marketplace/README.md', 'marketplace/listing.json']);
  assert.equal(result.synced, true, JSON.stringify(result));
  // The title the page has and the app does not; the kind and the id stay.
  assert.deepEqual(JSON.parse(await read(root, 'marketplace/listing.json')), {
    id: 'acme/storefront',
    kind: 'bitakit.starter',
    title: 'Storefront for shops',
  });
  assert.equal(
    await read(root, 'marketplace/README.md'),
    '# Storefront\n\nEdited on the website.\n',
  );
  // The app's own README is not the page's any more, and it is untouched.
  assert.equal(await read(root, 'README.md'), '# Storefront\n');
});

/** A plugin package with a page of its own and a page text whose generated table is still empty. */
async function packageWithPage(t, extra = {}) {
  const { generatedBlocks } = await import('@bitakit/marketplace-format');
  const { begin, end } = generatedBlocks.provides;
  const text = `# Price field\n\n## What you get\n\n${begin}\n${end}\n`;
  const root = await project(
    pluginPackage({
      'src/ui/pages/index.tsx': 'export default function Page() {\n  return null;\n}\n',
      'marketplace/README.md': text,
      ...extra,
    }),
    t,
  );
  return { root, text };
}
const findingNames = (check) => check.findings.map((finding) => finding.name);

test('publish --dry-run carries the page check: the list of marketplace check, and writes nothing', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const { root, text } = await packageWithPage(t);
  const run = await bitakitWith(market.env, root, 'publish', '--dry-run', '--json');
  assert.equal(run.code, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  // The findings never change the answer: the listing is fine, so the dry run is.
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.check), ['standard', 'ready', 'findings']);
  assert.equal(result.check.standard, 1);
  assert.equal(result.check.ready, false);
  // "What you get" holds only its empty generated block: a dry run reads the page as it is on
  // disk, where that section has no text yet.
  assert.deepEqual(findingNames(result.check), [
    'pictures-no-phone',
    'pictures-no-dark',
    'summary-short',
    'text-short',
    'text-section-missing:what-you-get',
    'text-section-missing:how-to-use',
    'agents-guide-not-shipped',
    'keywords-missing',
    'repository-missing',
  ]);
  for (const finding of result.check.findings)
    assert.deepEqual(Object.keys(finding), ['name', 'level', 'message', 'fix', 'files']);
  // What a dry run said before is still there.
  assert.match(result.hints.join('\n'), /first publish asks for the item id/);
  assert.equal(result.listing.id, '<publisher>/price-field');
  assert.equal(result.listing.permissions, undefined);
  // A dry run reads: the generated table is filled by marketplace check, not here.
  assert.equal(await read(root, 'marketplace/README.md'), text);
  assert.deepEqual(market.calls, []);

  const shown = await bitakitWith(market.env, root, 'publish', '--dry-run');
  assert.equal(shown.code, 0, shown.stderr);
  assert.match(
    shown.stdout,
    /\n\nPage check \(standard 1\): 6 findings below the standard \(a draft is accepted with them\)\.\n {2}pictures-no-phone {2}No picture shows the item on a phone\.\n/,
  );
  assert.match(
    shown.stdout,
    /\n {2}text-section-missing:how-to-use {2}.*\n {2}Run npx bitakit marketplace check for the fixes\.\n/,
  );
  // Tips and every fix stay with marketplace check; the hints are printed as before.
  assert.doesNotMatch(shown.stdout, /keywords-missing|fix:/);
  assert.match(shown.stdout, /\n\nHints:\n {2}- The first publish asks for the item id/);
  assert.match(shown.stdout, /Nothing was sent \(--dry-run\)/);

  // The command itself fills the table it found empty, so "What you get" has its text there;
  // everything else is the same list.
  const { checkMarketplacePage } = await import('../src/marketplace-check.mjs');
  const checked = await checkMarketplacePage({ cwd: root, env: market.env });
  assert.deepEqual(checked.wrote, ['marketplace/README.md']);
  assert.deepEqual(
    findingNames(checked),
    findingNames(result.check).filter((name) => name !== 'text-section-missing:what-you-get'),
  );
  // For the page as it now is on disk, a dry run lists exactly what the command lists.
  const again = await publish({ cwd: root, dryRun: true, env: market.env });
  assert.deepEqual(again.check.findings, checked.findings);
});

test('a dry run and marketplace check list the same errors when package.json is refused and a named file is missing', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const { root } = await packageWithPage(t, {
    'package.json': manifest({ private: true }),
    'marketplace/listing.json': { id: 'acme/price-field', cover: 'banner.png' },
  });
  // The command first: it fills the generated table, and both then read the same page.
  const { checkMarketplacePage } = await import('../src/marketplace-check.mjs');
  const checked = await checkMarketplacePage({ cwd: root, env: market.env });
  const dry = await publish({ cwd: root, dryRun: true, env: market.env });
  const issues = [
    {
      source: 'package.json',
      message:
        '"private": true keeps the package off npm; the marketplace lists packages published there.',
    },
    {
      source: 'marketplace/listing.json',
      message: 'listing.json names banner.png, but the folder has no such file.',
    },
  ];
  // One run says everything there is to fix, not the missing file only after package.json is right.
  assert.equal(dry.ok, false);
  assert.deepEqual(dry.issues, issues);
  assert.deepEqual(
    dry.check.findings.filter((finding) => finding.level === 'error').map(({ message }) => message),
    issues.map(({ source, message }) => `${source}: ${message}`),
  );
  assert.deepEqual(dry.check.findings, checked.findings);
  // The terminal says each once, under "To fix", and does not repeat them in the page check.
  const text = formatPublish(dry).join('\n');
  assert.equal(text.split('names banner.png').length, 2);
  assert.match(
    text,
    /To fix:\n {2}- package\.json: "private": true[^\n]*\n {2}- marketplace\/listing\.json: listing\.json names banner\.png/,
  );
  // npm is not asked while the package itself is refused.
  assert.ok(market.calls.length === 0);
});

test('the dry run says what npm said, and does not repeat an issue as a finding', async (t) => {
  const market = await stub(t, { onNpm: [] });
  const { root } = await packageWithPage(t);
  const dry = await publish({ cwd: root, dryRun: true, env: market.env });
  assert.equal(dry.ok, true);
  assert.equal(dry.check.findings.at(-1).name, 'not-on-npm');
  assert.equal(dry.check.findings.at(-1).level, 'note');

  // npm cannot be reached: whether the version is there stays unknown, so there is no note.
  const unreachable = await publish({
    cwd: root,
    dryRun: true,
    env: market.env,
    fetch: async () => {
      throw new TypeError('fetch failed');
    },
  });
  assert.match(unreachable.hints.join('\n'), /npm could not be reached/);
  assert.ok(!findingNames(unreachable.check).includes('not-on-npm'));

  // An issue is an error of the check too, and the terminal says it once.
  const { root: wrong } = await packageWithPage(t, {
    'marketplace/listing.json': { id: 'acme/price', version: '9.9.9' },
  });
  const refused = await publish({ cwd: wrong, dryRun: true, env: market.env });
  assert.equal(refused.ok, false);
  assert.equal(refused.check.ready, false);
  assert.deepEqual(
    refused.check.findings.filter((finding) => finding.level === 'error'),
    [
      {
        name: 'listing-invalid',
        level: 'error',
        message:
          'marketplace/listing.json: version is "9.9.9", but package.json says "1.2.0". Remove the field.',
        fix: refused.check.findings[0].fix,
        files: [],
      },
    ],
  );
  const text = formatPublish(refused).join('\n');
  assert.equal(text.split('version is "9.9.9"').length, 2);
  assert.match(text, /To fix:\n {2}- marketplace\/listing\.json: version is "9\.9\.9"/);
  assert.match(text, /Page check \(standard 1\): 6 findings below the standard/);
});

test('a page that meets the standard, an app and a version folder in a dry run', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  // A package without a screen of its own needs no picture; its page here lacks nothing else.
  const { pageSections, wordLimits } = await import('@bitakit/marketplace-format');
  const sections = pageSections
    .filter((section) => section.always)
    .map(
      (section) => `## ${section.title}\n\n${'What it does, said in plain words. '.repeat(14)}\n`,
    )
    .join('\n');
  assert.ok(sections.length > wordLimits.text.min);
  const root = await project(
    {
      'package.json': manifest({
        description: 'A price field with a currency, for every form of a KnightCMS site.',
        keywords: ['price'],
        repository: 'github:acme/price-field',
        files: ['dist', 'AGENTS.md'],
      }),
      'AGENTS.md': '# Price field\n',
      'marketplace/listing.json': { id: 'acme/price-field' },
      'marketplace/README.md': `# Price field\n\n${sections}`,
      'marketplace/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"/>',
      'marketplace/cover.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640"/>',
    },
    t,
  );
  const ready = await publish({ cwd: root, dryRun: true, env: market.env });
  assert.deepEqual(ready.check, { standard: 1, ready: true, findings: [] });
  assert.match(
    formatPublish(ready).join('\n'),
    /\n\nPage check \(standard 1\): the page meets the standard\.\n/,
  );

  // An app handed in as a starter: its packed archive is no pending field, and what
  // package.json says about an npm package is not asked.
  const app = await starterApp(t);
  const starter = await publish({ cwd: app, dryRun: true, starter: true, env: market.env });
  assert.equal(starter.ok, true);
  assert.deepEqual(findingNames(starter.check), [
    'cover-missing',
    'pictures-no-phone',
    'pictures-no-dark',
    'summary-short',
    'text-is-package-readme',
  ]);

  // A complete version folder is no project: nothing says what sort of item it is.
  const folder = await project(
    {
      'v/listing.json': {
        format: 'bitakit.listing@1',
        id: 'acme/shop-returns',
        version: '1.0.0',
        kind: 'knightcms.template',
        product: { id: 'knightcms' },
        title: 'Shop returns',
        summary: 'Return requests for a shop.',
        artifact: {
          type: 'file',
          path: 'shop-returns.json',
          format: 'knightcms.template@1',
          sha256: '0'.repeat(64),
        },
      },
      'v/shop-returns.json': '{}',
    },
    t,
  );
  const version = await publish({ cwd: folder, folder: 'v', dryRun: true, env: market.env });
  assert.equal(version.ok, true);
  assert.ok(!('check' in version));
  assert.doesNotMatch(formatPublish(version).join('\n'), /Page check/);
});

test('a draft is never blocked by findings: publish without --dry-run is as before', async (t) => {
  const market = await stub(t, { onNpm: [published] });
  const { root, text } = await packageWithPage(t);
  // The same page a dry run finds below the standard is taken as a draft.
  const dry = await publish({ cwd: root, dryRun: true, env: market.env });
  assert.equal(dry.check.ready, false);
  const result = await publish({ cwd: root, env: market.env });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.equal(result.status, 'draft');
  assert.ok(!('check' in result));
  assert.doesNotMatch(formatPublish(result).join('\n'), /Page check/);
  // The hand-in sends the page as it is on disk and fills no table.
  assert.equal(await read(root, 'marketplace/README.md'), text);
  const sent = market.puts.find((put) => put.path.endsWith('README.md'));
  assert.equal(sent.bytes.toString(), text);
});
