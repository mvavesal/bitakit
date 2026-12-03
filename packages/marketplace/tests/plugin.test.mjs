// The in-app half of @bitakit/marketplace: the /v1 client, the installer contract, the browse
// service in both modes and what cards carry. Runs against the built package (`npm test` builds).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createRuntime } from '@bitakit/core';
import {
  apiPaths,
  CatalogRequestError,
  checkCatalog,
  createCatalogClient,
  defineMarketplaceInstaller,
  discoverInstallers,
  findItems,
} from '../dist/index.js';
import marketplacePlugin from '../dist/plugin.js';
import installersService from '../dist/server/services/installers.js';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fileBytes = new TextEncoder().encode('{"template":true}');
const listing = {
  format: 'bitakit.listing@1',
  id: 'knightcms/shop-returns',
  version: '1.2.0',
  kind: 'knightcms.template',
  product: { id: 'knightcms', range: '*' },
  title: 'Shop returns',
  summary: 'Return requests.',
  contains: [],
  needs: { plugins: [], setup: [] },
  extends: [],
  images: [],
  artifact: {
    type: 'file',
    path: 'shop-returns.json',
    format: 'knightcms.template@1',
    sha256: sha256(fileBytes),
  },
};

/** A fetch that records each request and answers from `routes` (path + search → Response). */
function stubFetch(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ url: target.href, init });
    const answer = routes[target.pathname + target.search];
    return answer ? answer() : new Response('missing', { status: 404 });
  };
  return { fetch, calls };
}
const json =
  (value, status = 200) =>
  () =>
    Response.json(value, { status });

test('the /v1 paths carry only the filters that are set, lists comma-separated', () => {
  assert.equal(apiPaths.products(), '/v1/products');
  assert.equal(apiPaths.items(), '/v1/items');
  assert.equal(
    apiPaths.items({
      product: 'knightcms',
      scope: 'all',
      kind: [],
      category: ['email', 'commerce'],
      q: 'shop',
    }),
    '/v1/items?product=knightcms&category=email%2Ccommerce&q=shop',
  );
  assert.equal(
    apiPaths.items({ product: 'knightcms', packages: true, installWay: ['in-app'] }),
    '/v1/items?product=knightcms&installWay=in-app',
  );
  assert.equal(
    apiPaths.items({ product: 'knightcms', packages: false, installWay: ['in-app', 'build'] }),
    '/v1/items?product=knightcms&packages=false&installWay=in-app%2Cbuild',
  );
  assert.equal(
    apiPaths.item('knightcms/shop-returns', '1.0.0'),
    '/v1/items/knightcms/shop-returns?version=1.0.0',
  );
  assert.equal(
    apiPaths.file('knightcms/shop-returns', '1.0.0', 'pictures/a b.svg'),
    '/files/knightcms/shop-returns/1.0.0/pictures/a%20b.svg',
  );
});

test('the client reads without credentials and turns error answers into CatalogRequestError', async () => {
  const { fetch, calls } = stubFetch({
    '/v1/items/knightcms/shop-returns?version=1.2.0': json({ id: 'knightcms/shop-returns' }),
    '/v1/items/knightcms/nope': json({ error: { code: 'NOT_FOUND', message: 'Not here.' } }, 404),
    '/v1/products': () => new Response('<html>down</html>', { status: 502 }),
  });
  const client = createCatalogClient({ url: 'https://marketplace.example', fetch });
  assert.deepEqual(await client.item('knightcms/shop-returns', '1.2.0'), {
    id: 'knightcms/shop-returns',
  });
  assert.equal(calls[0].init.credentials, 'omit');
  await assert.rejects(client.item('knightcms/nope'), (error) => {
    assert.ok(error instanceof CatalogRequestError);
    assert.deepEqual([error.status, error.code, error.message], [404, 'NOT_FOUND', 'Not here.']);
    return true;
  });
  await assert.rejects(client.products(), { code: 'UNAVAILABLE', status: 502 });
  assert.throws(() => createCatalogClient({ url: 'file:///etc' }), /http or https/);
});

test('an artifact is accepted only when it matches the listing sha256', async () => {
  const path = '/files/knightcms/shop-returns/1.2.0/shop-returns.json';
  const good = stubFetch({ [path]: () => new Response(fileBytes) });
  const bytes = await createCatalogClient({ url: 'https://m.example', fetch: good.fetch }).artifact(
    listing,
  );
  assert.deepEqual([...bytes], [...fileBytes]);

  const changed = stubFetch({ [path]: () => new Response('{"template":false}') });
  await assert.rejects(
    createCatalogClient({ url: 'https://m.example', fetch: changed.fetch }).artifact(listing),
    { code: 'INTEGRITY' },
  );
  const npm = {
    ...listing,
    artifact: { type: 'npm', name: 'x', version: '1.0.0', integrity: 'sha512-x' },
  };
  await assert.rejects(
    createCatalogClient({ url: 'https://m.example', fetch: good.fetch }).artifact(npm),
    /npm package/,
  );
});

test('installers are found by their marker; anything else in their folder is refused', () => {
  const template = defineMarketplaceInstaller({ kind: 'knightcms.template', install: () => {} });
  assert.equal(template.type, 'marketplace.installer');
  assert.ok(Object.isFrozen(template));
  assert.throws(() => defineMarketplaceInstaller({ kind: 'x' }), /kind and an install/);
  const theme = defineMarketplaceInstaller({ kind: 'knightcms.theme', install: () => {} });
  const found = discoverInstallers([
    { value: template, path: 'template', source: 'a.ts' },
    { value: { theme }, path: 'more', source: 'b.ts' },
  ]);
  assert.deepEqual(
    found.map((installer) => installer.kind),
    ['knightcms.template', 'knightcms.theme'],
  );
  // A file in the installers folder that exports something else is a mistake, not skipped.
  assert.throws(
    () => discoverInstallers([{ value: { kind: 'x' }, path: 'other', source: 'c.ts' }]),
    /Invalid contribution in c\.ts/,
  );
});

test('the install state follows the installer of the kind, its installed list and its check', async () => {
  const service = installersService.create({});
  const context = { ctx: {}, services: {}, application: { bundle: 'knightcms' } };
  const card = (id, version, kind = 'knightcms.template', installWay = 'in-app') => ({
    id,
    version,
    title: id,
    kind: { id: kind, label: 'Template', installWay },
    product: { id: 'knightcms', name: 'KnightCMS', range: '*' },
  });
  const checks = [];
  const remove = service.register([
    defineMarketplaceInstaller({
      kind: 'knightcms.template',
      installed: () => [
        { id: 'a/current', version: '1.0.0' },
        { id: 'a/old', version: '1.0.0' },
      ],
      check: (entry) => {
        checks.push(entry.id);
        return { state: 'needs', reasons: ['A mail sender'] };
      },
      install: () => {},
    }),
  ]);
  assert.throws(
    () =>
      service.register([
        defineMarketplaceInstaller({ kind: 'knightcms.template', install: () => {} }),
      ]),
    /Two marketplace installers/,
  );
  const states = await service.states(
    [
      card('a/current', '1.0.0'),
      card('a/old', '1.2.0'),
      card('a/new', '1.0.0'),
      card('a/theme', '1.0.0', 'other.theme'),
      card('a/plugin', '1.0.0', 'bitakit.plugin', 'build'),
    ],
    context,
  );
  assert.deepEqual(
    states.map((entry) => entry.install),
    [
      { state: 'installed' },
      { state: 'update', installed: '1.0.0' },
      { state: 'installable' },
      { state: 'unavailable', reason: 'This app cannot install template items.' },
      { state: 'unavailable', reason: "A package: add it to the app's code and build the app." },
    ],
  );
  // The installer's own check runs only for an item that is not installed yet.
  assert.deepEqual(await service.state(card('a/current', '1.0.0'), listing, context), {
    state: 'installed',
  });
  assert.deepEqual(
    await service.state(card('a/new', '1.0.0'), { ...listing, id: 'a/new' }, context),
    {
      state: 'needs',
      reasons: ['A mail sender'],
    },
  );
  assert.deepEqual(checks, ['a/new']);
  remove();
  assert.equal(service.of('knightcms.template'), undefined);
});

test('without published operations the page reads the public API for its own product', async (t) => {
  const answer = { items: [], facets: { scope: [], kinds: [], categories: [], contains: [] } };
  const { fetch, calls } = stubFetch({
    '/v1/items?product=knightcms&category=email': json(answer),
    '/v1/items/knightcms/shop-returns': json({
      id: 'knightcms/shop-returns',
      version: '1.2.0',
      listing,
      readme: null,
    }),
  });
  t.mock.method(globalThis, 'fetch', fetch);
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    configOverrides: { marketplace: { catalog: { url: 'https://m.example' } } },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  const browse = runtime.services.marketplace.browse;
  assert.equal(browse.served, false);
  assert.equal(browse.url, 'https://m.example');
  await browse.list({ category: ['email'] });
  assert.deepEqual(browse.state.get().list, { view: answer, status: 'ready', error: '' });
  await browse.item('knightcms/shop-returns');
  const item = browse.state.get().item.data;
  assert.equal(item.id, 'knightcms/shop-returns');
  assert.equal('listing' in item, false);
  assert.equal(
    browse.download({ ...item, artifact: listing.artifact }),
    'https://m.example/files/knightcms/shop-returns/1.2.0/shop-returns.json',
  );
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      'https://m.example/v1/items?product=knightcms&category=email',
      'https://m.example/v1/items/knightcms/shop-returns',
    ],
  );
  await assert.rejects(
    browse.install({ id: 'knightcms/shop-returns', version: '1.2.0' }),
    /installs nothing/,
  );
});

test('an app whose people cannot build it asks the marketplace without packages', async (t) => {
  const answer = { items: [], facets: { scope: [], kinds: [], categories: [], contains: [] } };
  const { fetch, calls } = stubFetch({
    '/v1/items?product=knightcms&packages=false&installWay=in-app': json(answer),
  });
  t.mock.method(globalThis, 'fetch', fetch);
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    configOverrides: { marketplace: { catalog: { url: 'https://m.example', packages: false } } },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  await runtime.services.marketplace.browse.list({ installWay: ['in-app'] });
  assert.equal(runtime.services.marketplace.browse.state.get().list.status, 'ready');
  assert.deepEqual(
    calls.map((call) => call.url),
    ['https://m.example/v1/items?product=knightcms&packages=false&installWay=in-app'],
  );
});

test('with published operations the page calls them, never the marketplace itself', async (t) => {
  const view = { items: [], facets: { scope: [], kinds: [], categories: [], contains: [] } };
  const { fetch, calls } = stubFetch({ '/api/rpc/marketplace.items': json({ data: view }) });
  t.mock.method(globalThis, 'fetch', fetch);
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    remote: {
      endpoint: 'https://app.example/api/rpc',
      operations: ['marketplace.items', 'marketplace.item', 'marketplace.install'],
    },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  const browse = runtime.services.marketplace.browse;
  assert.equal(browse.served, true);
  await browse.list({ q: 'shop' });
  assert.deepEqual(browse.state.get().list, { view, status: 'ready', error: '' });
  assert.deepEqual(
    calls.map((call) => [call.url, call.init.method, call.init.body]),
    [['https://app.example/api/rpc/marketplace.items', 'POST', '{"q":"shop"}']],
  );
});

test('cards carry the icon and the cover, the first image standing in for a missing cover', () => {
  const product = {
    format: 'bitakit.product@1',
    id: 'knightcms',
    name: 'KnightCMS',
    summary: 'A CMS.',
    kinds: [
      {
        id: 'knightcms.template',
        label: 'Template',
        installWay: 'in-app',
        formats: ['knightcms.template@1'],
      },
    ],
  };
  const entry = (source, value) => ({ source, value });
  const { catalog, issues } = checkCatalog({
    products: [entry('product.json', product)],
    kindDecisions: entry('kinds.json', { 'knightcms.template': 'approved' }),
    categories: entry('categories.json', []),
    suggestions: entry('suggestions.json', {}),
    items: [
      {
        id: 'knightcms/shop-returns',
        listings: [
          entry('1.2.0', {
            ...listing,
            icon: 'icon.png',
            images: ['pictures/one.png', 'pictures/two.png'],
          }),
        ],
      },
    ],
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(findItems(catalog).items[0].media, {
    icon: 'icon.png',
    cover: 'pictures/one.png',
  });
});
