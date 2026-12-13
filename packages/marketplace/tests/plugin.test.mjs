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
  installedView,
  inventoryPackages,
  withPackageState,
} from '../dist/index.js';
import marketplacePlugin from '../dist/plugin.js';
import itemsOperation from '../dist/server/actions/items.js';
import uninstallOperation from '../dist/server/actions/uninstall.js';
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
  // Starters are asked for explicitly; an app's own list never does.
  assert.equal(
    apiPaths.items({ starters: true, installWay: ['create'] }),
    '/v1/items?starters=true&installWay=create',
  );
  assert.equal(apiPaths.items({ starters: false }), '/v1/items');
  assert.equal(
    apiPaths.items({ artifact: ['file'], installWay: ['in-app'] }),
    '/v1/items?installWay=in-app&artifact=file',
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
  assert.deepEqual(await service.state(card('a/current', '0.9.0'), listing, context), {
    state: 'installed',
    installed: '1.0.0',
  });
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
  assert.deepEqual(browse.state.get().list, {
    view: answer,
    key: '{"category":["email"]}',
    status: 'ready',
    error: '',
  });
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
  await assert.rejects(browse.uninstall({ id: 'knightcms/shop-returns' }), /uninstalls nothing/);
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
  const { fetch, calls } = stubFetch({
    '/api/rpc/marketplace.items': json({ data: view }),
    '/api/rpc/marketplace.uninstall': json({ data: { href: null, message: 'Removed.' } }),
  });
  t.mock.method(globalThis, 'fetch', fetch);
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    remote: {
      endpoint: 'https://app.example/api/rpc',
      operations: [
        'marketplace.items',
        'marketplace.item',
        'marketplace.install',
        'marketplace.uninstall',
      ],
    },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  const browse = runtime.services.marketplace.browse;
  assert.equal(browse.served, true);
  await browse.list({ q: 'shop' });
  assert.deepEqual(browse.state.get().list, {
    view,
    key: '{"q":"shop"}',
    status: 'ready',
    error: '',
  });
  assert.deepEqual(await browse.uninstall({ id: 'knightcms/shop-returns' }), {
    href: null,
    message: 'Removed.',
  });
  assert.deepEqual(
    calls.map((call) => [call.url, call.init.method, call.init.body]),
    [
      ['https://app.example/api/rpc/marketplace.items', 'POST', '{"q":"shop"}'],
      [
        'https://app.example/api/rpc/marketplace.uninstall',
        'POST',
        '{"id":"knightcms/shop-returns"}',
      ],
    ],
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

test('an installer with uninstall makes its items removable, and the operation finds the item', async () => {
  const service = installersService.create({});
  const removed = [];
  service.register([
    defineMarketplaceInstaller({
      kind: 'knightcms.template',
      installed: () => [{ id: 'a/kept', version: '1.0.0' }],
      install: () => {},
    }),
    defineMarketplaceInstaller({
      kind: 'knightcms.theme',
      installed: () => [{ id: 'a/theme', version: '2.0.0' }],
      install: () => {},
      uninstall: (item, context) => {
        removed.push([item, context.ctx.organization.id]);
        return { message: 'Theme removed.' };
      },
    }),
  ]);
  const ctx = { organization: { id: 'org-1' } };
  const context = { ctx, services: {}, application: {} };
  const card = (id, version, kind) => ({
    id,
    version,
    kind: { id: kind, label: 'Item', installWay: 'in-app' },
  });
  const states = await service.states(
    [card('a/kept', '1.0.0', 'knightcms.template'), card('a/theme', '2.1.0', 'knightcms.theme')],
    context,
  );
  assert.deepEqual(
    states.map((entry) => entry.install),
    [{ state: 'installed' }, { state: 'update', installed: '2.0.0', removable: true }],
  );
  assert.equal(await service.installedItem('a/kept', context), undefined);

  const services = { marketplace: { installers: service } };
  const run = (id) => uninstallOperation.execute({ input: { id }, ctx, services, application: {} });
  assert.deepEqual(await run('a/theme'), { href: null, message: 'Theme removed.' });
  assert.deepEqual(removed, [[{ id: 'a/theme', version: '2.0.0' }, 'org-1']]);
  // Without an installer that can remove it, the organization has nothing to uninstall.
  await assert.rejects(run('a/kept'), (error) => error.code === 'NOT_FOUND');
  assert.equal(uninstallOperation.access, 'organization');
});

test('packages the app has are installed or have an update; the list counts and narrows both', async () => {
  const inventory = {
    static: {
      plugins: [
        { package: { name: '@acme/notes', version: '1.0.0' } },
        { package: { name: '@acme/notes', version: '1.0.0' } },
        { package: { name: '@acme/search', version: '2.0.0' } },
        { package: { name: '@acme/old', version: '0.1.0' }, selected: false },
        { package: { name: '@acme/local', version: null } },
        { package: null },
      ],
    },
  };
  const packages = inventoryPackages(inventory);
  assert.deepEqual(packages, [
    { name: '@acme/notes', version: '1.0.0' },
    { name: '@acme/search', version: '2.0.0' },
  ]);
  const unavailable = { state: 'unavailable', reason: 'A package.' };
  const card = (id, npm, install) => ({
    id,
    ...(npm ? { package: npm } : {}),
    ...(install ? { install } : {}),
  });
  const items = [
    card('acme/notes', { name: '@acme/notes', version: '1.2.0' }, unavailable),
    card('acme/search', { name: '@ACME/search', version: '2.0.0' }, unavailable),
    card('acme/other', { name: '@acme/other', version: '1.0.0' }, unavailable),
    card('knightcms/shop-returns', undefined, { state: 'installed' }),
    card('knightcms/emails', undefined, { state: 'installable' }),
  ].map((item) => withPackageState(item, packages));
  assert.deepEqual(
    items.map((item) => item.install),
    [
      { state: 'update', installed: '1.0.0', removable: true },
      { state: 'installed', removable: true },
      unavailable,
      { state: 'installed' },
      { state: 'installable' },
    ],
  );
  assert.equal(
    withPackageState(card('acme/notes', { name: '@acme/notes', version: '0.9.0' }), packages)
      .install.installed,
    '1.0.0',
  );
  // An item page has the npm artifact instead of the card's package field.
  assert.deepEqual(
    withPackageState(
      { artifact: { type: 'npm', name: '@acme/notes', version: '1.0.0', integrity: 'x' } },
      packages,
    ).install,
    { state: 'installed', removable: true },
  );
  // Names compare without case on both sides, also for a list not read by inventoryPackages.
  assert.deepEqual(
    withPackageState(card('acme/notes', { name: '@acme/notes', version: '1.0.0' }), [
      { name: '@ACME/Notes', version: '1.0.0' },
    ]).install,
    { state: 'installed', removable: true },
  );

  const facets = { scope: [], kinds: [], categories: [], contains: [] };
  const view = { items, facets };
  const counts = [
    { id: 'all', label: 'All items', count: 5 },
    { id: 'installed', label: 'Installed', count: 3 },
    { id: 'update', label: 'Update available', count: 1 },
  ];
  assert.deepEqual(installedView(view).facets.install, counts);
  assert.equal(installedView(view).items.length, 5);
  assert.deepEqual(
    installedView(view, 'installed').items.map((item) => item.id),
    ['acme/notes', 'acme/search', 'knightcms/shop-returns'],
  );
  assert.deepEqual(installedView(view, 'update').facets.install, counts);
  assert.deepEqual(
    installedView(view, 'update').items.map((item) => item.id),
    ['acme/notes'],
  );

  // marketplace.items answers the same view for this organization, narrowed by `status`.
  const answered = [];
  const services = {
    marketplace: {
      catalog: {
        items: async (query) => {
          answered.push(query);
          return { items: items.slice(3), facets };
        },
      },
      installers: { states: async (cards) => cards },
    },
  };
  const result = await itemsOperation.execute({
    input: { q: 'shop', status: 'installed' },
    ctx: {},
    services,
    application: { bundle: 'knightcms' },
    config: { plugin: { get: (_key, fallback) => fallback } },
  });
  assert.deepEqual(answered, [{ q: 'shop', product: 'knightcms', packages: true }]);
  assert.deepEqual(
    result.items.map((item) => item.id),
    ['knightcms/shop-returns'],
  );
  assert.deepEqual(
    result.facets.install.map((facet) => facet.count),
    [2, 1, 0],
  );
});

test('a package card names its npm package, so an app can tell it has it', () => {
  const entry = (source, value) => ({ source, value });
  const { catalog, issues } = checkCatalog({
    products: [],
    kindDecisions: entry('kinds.json', {}),
    categories: entry('categories.json', []),
    suggestions: entry('suggestions.json', {}),
    items: [
      {
        id: 'bitakit/notes',
        listings: [
          entry('1.0.0', {
            ...listing,
            id: 'bitakit/notes',
            version: '1.0.0',
            kind: 'bitakit.plugin',
            product: { id: '*' },
            artifact: {
              type: 'npm',
              name: '@acme/notes',
              version: '1.0.1',
              integrity: 'sha512-a=',
            },
          }),
        ],
      },
    ],
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(findItems(catalog).items[0].package, { name: '@acme/notes', version: '1.0.1' });
});

test('marketplace.open shows how many items have an update, counted in marketplace.browse', async (t) => {
  const facets = { scope: [], kinds: [], categories: [], contains: [] };
  const card = (id, npm, install) => ({
    id,
    ...(npm ? { package: npm } : {}),
    ...(install ? { install } : {}),
  });
  const unavailable = { state: 'unavailable', reason: 'A package.' };
  let instant = { state: 'update', installed: '1.0.0', removable: true };
  const view = () => ({
    items: [
      card('acme/notes', { name: '@acme/notes', version: '1.2.0' }, unavailable),
      card('acme/search', { name: '@acme/search', version: '2.0.0' }, unavailable),
      card('knightcms/shop-returns', undefined, instant),
      card('knightcms/emails', undefined, { state: 'installable' }),
    ],
    facets,
  });
  const { fetch, calls } = stubFetch({
    '/api/rpc/marketplace.items': () => Response.json({ data: view() }),
    '/api/rpc/marketplace.uninstall': json({ data: { message: 'Removed.' } }),
  });
  t.mock.method(globalThis, 'fetch', fetch);
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    remote: {
      endpoint: 'https://app.example/api/rpc',
      operations: ['marketplace.items', 'marketplace.uninstall'],
    },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  const browse = runtime.services.marketplace.browse;
  const open = () => runtime.actions.get('marketplace.open');
  assert.deepEqual(browse.state.get().updates, { count: 0, status: 'idle' });
  assert.equal(open().badge, undefined, 'no badge before the first count');
  assert.equal(open().tooltip, undefined);

  await browse.checkUpdates([
    { name: '@acme/notes', version: '1.0.0' },
    { name: '@acme/search', version: '2.0.0' },
  ]);
  assert.deepEqual(browse.state.get().updates, { count: 2, status: 'ready' });
  assert.equal(open().badge, 2, 'one package and one Instant item have an update');
  assert.equal(open().tooltip, '2 updates available');
  assert.deepEqual(
    calls.map((call) => [call.url, call.init.body]),
    [['https://app.example/api/rpc/marketplace.items', '{}']],
  );

  // An uninstall counts again with the same packages.
  instant = { state: 'installed', removable: true };
  await browse.uninstall({ id: 'knightcms/shop-returns' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls.at(-1).url, 'https://app.example/api/rpc/marketplace.items');
  assert.deepEqual(browse.state.get().updates, { count: 1, status: 'ready' });
  assert.equal(open().tooltip, '1 update available');

  // A failed count keeps the last one.
  t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 503 }));
  await browse.checkUpdates([]);
  assert.deepEqual(browse.state.get().updates, { count: 1, status: 'error' });
});

test('browse-only, the update count asks only for packages, and catalog.updates: false turns it off', async (t) => {
  const facets = { scope: [], kinds: [], categories: [], contains: [] };
  const { fetch, calls } = stubFetch({
    '/v1/items?product=knightcms&installWay=build': json({
      items: [{ id: 'acme/notes', package: { name: '@acme/notes', version: '1.2.0' } }],
      facets,
    }),
  });
  t.mock.method(globalThis, 'fetch', fetch);
  const start = async (catalog) => {
    const runtime = createRuntime({
      plugins: [marketplacePlugin()],
      bundle: 'knightcms',
      configOverrides: { marketplace: { catalog: { url: 'https://m.example', ...catalog } } },
    });
    await runtime.start();
    t.after(() => runtime.stop());
    return runtime;
  };
  const notes = [{ name: '@acme/notes', version: '1.0.0' }];

  const browseOnly = await start({});
  await browseOnly.services.marketplace.browse.checkUpdates([]);
  assert.equal(calls.length, 0, 'an app without packages has nothing to update browse-only');
  await browseOnly.services.marketplace.browse.checkUpdates(notes);
  assert.deepEqual(
    calls.map((call) => call.url),
    ['https://m.example/v1/items?product=knightcms&installWay=build'],
  );
  assert.equal(browseOnly.actions.get('marketplace.open').badge, 1);

  const off = await start({ updates: false });
  await off.services.marketplace.browse.checkUpdates(notes);
  assert.equal(calls.length, 1, 'catalog.updates: false loads nothing');
  assert.deepEqual(off.services.marketplace.browse.state.get().updates, {
    count: 0,
    status: 'idle',
  });
  assert.equal(off.actions.get('marketplace.open').badge, undefined);
});

test('previews prioritize screenshots and preserve a first screenshot used as the cover', async () => {
  const { itemPictures } = await import('../dist/ui/components/media.js');
  const pictures = (cover, images) => itemPictures({ files: { cover, images } });
  assert.deepEqual(pictures('cover.webp', ['screenshots/editor.webp']), [
    'screenshots/editor.webp',
  ]);
  assert.deepEqual(pictures('screenshots/01.jpg', ['screenshots/02.jpg']), [
    'screenshots/01.jpg',
    'screenshots/02.jpg',
  ]);
  assert.deepEqual(pictures('cover.webp', []), ['cover.webp']);
  assert.deepEqual(pictures(undefined, []), []);
});

test('protected pages and expired installs recognize UNAUTHORIZED and never confuse it with FORBIDDEN', async (t) => {
  let code = 'UNAUTHORIZED';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      { error: { code, message: 'Request declined' } },
      { status: code === 'UNAUTHORIZED' ? 401 : 403 },
    ),
  );
  const runtime = createRuntime({
    plugins: [marketplacePlugin()],
    remote: {
      endpoint: 'https://app.example/api/rpc',
      operations: [
        'marketplace.item',
        'marketplace.items',
        'marketplace.publisher',
        'marketplace.install',
      ],
    },
  });
  await runtime.start();
  t.after(() => runtime.stop());
  const browse = runtime.services.marketplace.browse;
  await Promise.all([browse.item('example/test'), browse.list(), browse.publisher('example')]);
  for (const key of ['item', 'list', 'publisher'])
    assert.equal(browse.state.get()[key].status, 'unauthorized');
  code = 'FORBIDDEN';
  await browse.item('example/test');
  assert.equal(browse.state.get().item.status, 'error');
  code = 'UNAUTHORIZED';
  await assert.rejects(browse.install({ id: 'example/test', version: '1.0.0' }));
  assert.equal(browse.state.get().item.status, 'unauthorized');
});
