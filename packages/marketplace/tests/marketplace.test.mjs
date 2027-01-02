import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bitakitKinds,
  checkCatalog,
  chooseCommand,
  copySkillsCommand,
  findItems,
  installSteps,
  installWays,
  itemDetail,
  jsonSchemas,
  kindSchema,
  listingFiles,
  listingPage,
  listingSchema,
  packageContains,
  pluginContents,
  packagePermissions,
  pageFiles,
  pluginParts,
  pageSchema,
  productSchema,
  sameContains,
  samePermissions,
  setupCommand,
  starterCommand,
  starterFormat,
  suggestCategories,
} from '../dist/index.js';

const knightcms = {
  format: 'bitakit.product@1',
  id: 'knightcms',
  name: 'KnightCMS',
  summary: 'A CMS built on BitaKit.',
  kinds: [
    {
      id: 'knightcms.template',
      label: 'Template',
      installWay: 'in-app',
      formats: ['knightcms.template@1'],
      contains: [
        { id: 'email-templates.emails', label: 'Emails' },
        { id: 'visual-workflows.workflows', label: 'Workflows' },
      ],
    },
  ],
};
const template = {
  format: 'bitakit.listing@1',
  id: 'knightcms/shop-returns',
  version: '1.0.0',
  kind: 'knightcms.template',
  product: { id: 'knightcms', range: '>=0.1 <1' },
  title: 'Shop returns',
  summary: 'Return requests with emails and a workflow.',
  contains: [{ id: 'email-templates.emails', count: 2 }],
  artifact: {
    type: 'file',
    path: 'shop-returns.json',
    format: 'knightcms.template@1',
    sha256: 'a'.repeat(64),
  },
};
const plugin = {
  format: 'bitakit.listing@1',
  id: 'bitakit/quick-search',
  version: '0.3.1',
  kind: 'bitakit.plugin',
  product: { id: '*' },
  title: 'Quick Search',
  summary: 'Search every action.',
  artifact: {
    type: 'npm',
    name: '@bitakit/quick-search',
    version: '0.3.1',
    integrity: 'sha512-abc=',
  },
};
const entry = (source, value) => ({ source, value });
const catalog = (overrides = {}) => ({
  products: [entry('products/knightcms/product.json', knightcms)],
  kindDecisions: entry('kinds.json', { 'knightcms.template': 'approved' }),
  categories: entry('categories.json', [
    { id: 'email', label: 'Email' },
    { id: 'old', label: 'Old', archived: true },
  ]),
  suggestions: entry('suggestions.json', { 'email-templates.emails': 'email' }),
  items: [
    {
      id: 'knightcms/shop-returns',
      record: entry('items/knightcms/shop-returns/item.json', { categories: ['email'] }),
      listings: [entry('1.0.0', template), entry('1.2.0', { ...template, version: '1.2.0' })],
    },
    { id: 'bitakit/quick-search', listings: [entry('0.3.1', plugin)] },
  ],
  ...overrides,
});
const messages = (input) => checkCatalog(input).issues.map((issue) => issue.message);

test('a consistent catalog resolves without issues', () => {
  const { catalog: result, issues } = checkCatalog(catalog());
  assert.deepEqual(issues, []);
  assert.deepEqual(
    result.kinds.map((kind) => [kind.id, kind.owner, kind.status]),
    [
      ['bitakit.plugin', 'bitakit', 'approved'],
      ['bitakit.starter', 'bitakit', 'approved'],
      ['knightcms.template', 'knightcms', 'approved'],
    ],
  );
  assert.deepEqual(
    result.items[0].listings.map((listing) => listing.version),
    ['1.2.0', '1.0.0'],
  );
  assert.deepEqual(result.items[1].record, { categories: [], featured: false, hidden: false });
});

test('schemas reject unknown fields, bad ids and paths leaving the folder', () => {
  assert.equal(listingSchema.safeParse({ ...template, categories: ['email'] }).success, false);
  assert.equal(listingSchema.safeParse({ ...template, id: 'shop-returns' }).success, false);
  assert.equal(listingSchema.safeParse({ ...template, version: '1.0' }).success, false);
  assert.equal(listingSchema.safeParse({ ...template, cover: '../secret.png' }).success, false);
  assert.equal(
    kindSchema.safeParse({ id: 'template', label: 'T', installWay: 'in-app' }).success,
    false,
  );
  assert.equal(
    productSchema.safeParse({
      ...knightcms,
      kinds: [{ ...knightcms.kinds[0], id: 'other.template' }],
    }).success,
    false,
  );
  // Starters are BitaKit's own kind; a product cannot declare one.
  const ownStarter = productSchema.safeParse({
    ...knightcms,
    kinds: [{ id: 'knightcms.site', label: 'Site', installWay: 'create' }],
  });
  assert.match(ownStarter.error.issues[0].message, /always a "bitakit.starter"/);
});

test('a kind needs the super admin before its items are listed', () => {
  const input = catalog({ kindDecisions: undefined });
  assert.ok(messages(input).includes('Kind "knightcms.template" is proposed, not approved.'));
  assert.equal(checkCatalog(input).catalog.items[0].listings.length, 0);
});

test('the kind follows the artifact', () => {
  const npmTemplate = { ...template, artifact: plugin.artifact };
  const foreignFormat = {
    ...template,
    artifact: { ...template.artifact, format: 'other.thing@1' },
  };
  const items = (listing) => [{ id: 'knightcms/shop-returns', listings: [entry('x', listing)] }];
  assert.ok(
    messages(catalog({ items: items(npmTemplate) })).includes(
      'A "knightcms.template" installs in the app; it cannot be an npm package.',
    ),
  );
  assert.ok(
    messages(catalog({ items: items(foreignFormat) })).includes(
      'Format "other.thing@1" is not a "knightcms.template" format.',
    ),
  );
});

test('references to products, contents and categories are checked', () => {
  const items = [
    {
      id: 'knightcms/shop-returns',
      record: entry('item.json', { categories: ['old', 'missing'] }),
      listings: [
        entry('x', {
          ...template,
          product: { id: '*' },
          contains: [{ id: 'shop.products', count: 1 }],
        }),
      ],
    },
  ];
  assert.deepEqual(messages(catalog({ items })), [
    'Category "old" is archived.',
    'Unknown category "missing".',
    'A "knightcms.template" works only with "knightcms".',
    'A "knightcms.template" does not list the contents "shop.products".',
  ]);
  assert.deepEqual(
    messages(
      catalog({
        suggestions: entry('s.json', { 'shop.products': 'email', 'email-templates.emails': 'old' }),
      }),
    ),
    ['No kind lists the contents "shop.products".', '"old" is not an active category.'],
  );
});

test('one format belongs to one kind, and ids stay unique', () => {
  const copy = {
    ...knightcms,
    id: 'other',
    kinds: [{ ...knightcms.kinds[0], id: 'other.template' }],
  };
  assert.deepEqual(
    messages(
      catalog({ products: [entry('a', knightcms), entry('b', copy), entry('c', knightcms)] }),
    ),
    [
      'Product "knightcms" is declared twice.',
      'Format "knightcms.template@1" already belongs to kind "knightcms.template".',
    ],
  );
});

test('suggestions come from the super admin map', () => {
  assert.deepEqual(suggestCategories(template.contains, { 'email-templates.emails': 'email' }), [
    'email',
  ]);
});

test('publishers are community unless the marketplace marks them official', () => {
  const trust = (input) =>
    findItems(checkCatalog(input).catalog).items.map((card) => [card.publisher, card.trust]);
  assert.deepEqual(trust(catalog()), [
    ['bitakit', 'community'],
    ['knightcms', 'community'],
  ]);
  const official = catalog({ publisherTrust: entry('publisher trust', { knightcms: 'official' }) });
  assert.deepEqual(trust(official), [
    ['bitakit', 'community'],
    ['knightcms', 'official'],
  ]);
  assert.equal(
    itemDetail(checkCatalog(official).catalog, 'knightcms/shop-returns').trust,
    'official',
  );
  for (const value of [{ acme: 'verified' }, { Acme: 'official' }])
    assert.equal(messages(catalog({ publisherTrust: entry('publisher trust', value) })).length, 1);
});

test('every item has a type: Package (build) or Instant (in-app), with a facet and a filter', () => {
  const resolved = checkCatalog(catalog()).catalog;
  const types = (filters) =>
    findItems(resolved, filters).items.map((card) => [card.id, card.kind.installWay]);
  assert.deepEqual(installWays.build.label, 'Package');
  assert.deepEqual(installWays['in-app'].label, 'Instant');
  const view = findItems(resolved, { product: 'knightcms' });
  assert.deepEqual(view.facets.installWays, [
    { id: 'in-app', label: 'Instant', count: 1 },
    { id: 'build', label: 'Package', count: 1 },
  ]);
  assert.deepEqual(types({ product: 'knightcms', installWay: ['build'] }), [
    ['bitakit/quick-search', 'build'],
  ]);
  assert.deepEqual(types({ product: 'knightcms', installWay: ['in-app', 'build'] }).length, 2);
  // The type facet counts like the kind facet: before its own filter.
  assert.equal(
    findItems(resolved, { product: 'knightcms', installWay: ['in-app'] }).facets.installWays.length,
    2,
  );
  // The type's name is a search word.
  assert.deepEqual(types({ q: 'package' }), [['bitakit/quick-search', 'build']]);
  assert.ok(types({ q: 'instant' }).every(([, way]) => way === 'in-app'));
  assert.ok(types({ q: 'instant' }).length > 0);
});

test('an app that cannot build leaves packages out of the list and every count', () => {
  const resolved = checkCatalog(catalog()).catalog;
  const view = findItems(resolved, { product: 'knightcms', packages: false });
  assert.deepEqual(
    view.items.map((card) => card.id),
    ['knightcms/shop-returns'],
  );
  assert.deepEqual(view.facets.installWays, [{ id: 'in-app', label: 'Instant', count: 1 }]);
  assert.deepEqual(
    view.facets.scope.map((facet) => [facet.id, facet.count]),
    [
      ['product', 1],
      ['general', 0],
    ],
  );
  assert.deepEqual(
    view.facets.kinds.map((facet) => facet.id),
    ['knightcms.template'],
  );
  // A person's filter cannot bring them back.
  assert.deepEqual(findItems(resolved, { packages: false, installWay: ['build'] }).items, []);
});

test('a starter is a third type: a whole app as an archive, listed only when asked for', () => {
  const starter = {
    format: 'bitakit.listing@1',
    id: 'acme/storefront',
    version: '1.2.0',
    kind: 'bitakit.starter',
    product: { id: 'knightcms', range: '>=0.3 <1' },
    title: 'Storefront',
    summary: 'A shop front for KnightCMS in Next.js.',
    needs: { setup: ['Create a read key in KnightCMS.'] },
    artifact: {
      type: 'file',
      path: 'storefront-1.2.0.tgz',
      format: starterFormat,
      sha256: 'b'.repeat(64),
    },
  };
  const withStarter = (listing = starter, overrides = {}) =>
    catalog({
      items: [...catalog().items, { id: 'acme/storefront', listings: [entry('1.2.0', listing)] }],
      ...overrides,
    });
  const { catalog: resolved, issues } = checkCatalog(withStarter());
  assert.deepEqual(issues, []);
  assert.equal(installWays.create.label, 'Starter');
  const ids = (filters) => findItems(resolved, filters).items.map((card) => card.id);

  // An app's list and its counts stay as they were: an app has no use for another app, and a
  // client released before starters cannot show one. A person's filter cannot bring them in.
  const plain = findItems(resolved, { product: 'knightcms' });
  assert.ok(!plain.items.some((card) => card.id === 'acme/storefront'));
  assert.deepEqual(
    plain.facets.installWays.map((facet) => facet.id),
    ['in-app', 'build'],
  );
  assert.deepEqual(ids({ installWay: ['create'] }), []);
  assert.deepEqual(ids({ q: 'storefront' }), []);

  // The marketplace's own pages ask for them.
  assert.deepEqual(
    findItems(resolved, { starters: true }).facets.installWays.find(
      (facet) => facet.id === 'create',
    ),
    { id: 'create', label: 'Starter', count: 1 },
  );
  assert.deepEqual(
    findItems(resolved, { starters: true, installWay: ['create'] }).items.map((card) => [
      card.id,
      card.kind.id,
      card.kind.installWay,
    ]),
    [['acme/storefront', 'bitakit.starter', 'create']],
  );
  assert.deepEqual(ids({ starters: true, q: 'starter' }), ['acme/storefront']);

  // The item itself is reachable by its id, and its page shows the command that creates it.
  const detail = itemDetail(resolved, 'acme/storefront');
  assert.equal(detail.artifact.format, 'bitakit.starter@1');
  assert.deepEqual(detail.needs.setup, ['Create a read key in KnightCMS.']);
  assert.equal(
    starterCommand(detail),
    'npm create @bitakit/app@latest storefront -- --starter acme/storefront',
  );
  assert.equal(
    starterCommand({ ...detail, version: '1.0.0' }),
    'npm create @bitakit/app@latest storefront -- --starter acme/storefront@1.0.0',
  );

  // Its artifact is the archive: never an npm package, never a file of another format.
  assert.deepEqual(messages(withStarter({ ...starter, artifact: plugin.artifact })), [
    'A "bitakit.starter" is a whole app in an archive; it cannot be an npm package.',
  ]);
  assert.deepEqual(
    messages(
      withStarter({
        ...starter,
        artifact: { ...starter.artifact, format: 'knightcms.template@1' },
      }),
    ),
    ['Format "knightcms.template@1" is not a "bitakit.starter" format.'],
  );
  // No product can claim the starter format for a kind of its own.
  const claims = {
    ...knightcms,
    kinds: [{ ...knightcms.kinds[0], formats: ['knightcms.template@1', starterFormat] }],
  };
  assert.deepEqual(
    messages(catalog({ products: [entry('products/knightcms/product.json', claims)] })),
    ['Format "bitakit.starter@1" already belongs to kind "bitakit.starter".'],
  );
});

test('JSON Schemas are exported for tools outside TypeScript', () => {
  const schemas = jsonSchemas();
  assert.equal(schemas.listing.properties.format.const, 'bitakit.listing@1');
  assert.ok(schemas.listing.required.includes('artifact'));
  assert.equal(schemas.product.additionalProperties, false);
  assert.deepEqual(schemas.publisherTrust.additionalProperties.enum, ['official', 'community']);
});

test('rangeText reads common product ranges as versions and keeps the rest as written', async () => {
  const { rangeText } = await import('../dist/range-text.js');
  assert.equal(rangeText('>=0.1.0 <1.0.0'), '0.1.0 – 0.x');
  assert.equal(rangeText('^1.2.0'), '1.2.0 – 1.x');
  assert.equal(rangeText('^0.3.0'), '0.3.0 – 0.3.x');
  assert.equal(rangeText('~1.2.3'), '1.2.3 – 1.2.x');
  assert.equal(rangeText('>=1.0.0'), '1.0.0 and later');
  assert.equal(rangeText('*'), 'any version');
  assert.equal(rangeText('1.0.0'), '1.0.0');
  assert.equal(rangeText('>=1.0.0 <1.5.3'), '>=1.0.0 <1.5.3');
  assert.equal(rangeText('1.x || 2.x'), '1.x || 2.x');
  assert.equal(rangeText('not a range'), 'not a range');
});

test('a product names its plugins, so item pages show their names and docs links', () => {
  const named = {
    ...knightcms,
    plugins: [
      {
        id: 'email-templates',
        name: 'Email templates',
        summary: 'Emails in every language.',
        docs: 'https://docs.example.com/email-templates',
      },
      { id: 'visual-workflows', name: 'Visual workflows' },
    ],
  };
  const needing = {
    ...template,
    docs: 'https://docs.example.com/shop-returns',
    needs: {
      plugins: [
        { id: 'email-templates', range: '^0.3.0' },
        { id: 'visual-workflows' },
        { id: 'media' },
      ],
      setup: ['A mail sender'],
    },
  };
  const { catalog: resolved, issues } = checkCatalog({
    ...catalog(),
    products: [entry('products/knightcms/product.json', named)],
    items: [
      {
        id: 'knightcms/shop-returns',
        record: entry('items/knightcms/shop-returns/item.json', { categories: ['email'] }),
        listings: [entry('1.0.0', needing)],
      },
    ],
  });
  assert.deepEqual(issues, []);
  const detail = itemDetail(resolved, 'knightcms/shop-returns');
  assert.equal(detail.docs, 'https://docs.example.com/shop-returns');
  assert.deepEqual(detail.needs, {
    plugins: [
      {
        id: 'email-templates',
        range: '^0.3.0',
        name: 'Email templates',
        summary: 'Emails in every language.',
        docs: 'https://docs.example.com/email-templates',
      },
      { id: 'visual-workflows', name: 'Visual workflows' },
      { id: 'media' },
    ],
    setup: ['A mail sender'],
  });
  // A product without plugins keeps working; its requirements show by id.
  assert.deepEqual(itemDetail(checkCatalog(catalog()).catalog, 'knightcms/shop-returns').needs, {
    plugins: [],
    setup: [],
  });
});

test('docs links are https only, and a product declares each plugin once', () => {
  const plugin = (docs) => ({
    ...knightcms,
    plugins: [{ id: 'blueprints', name: 'Blueprints', docs }],
  });
  assert.equal(
    productSchema.safeParse(plugin('https://docs.example.com/blueprints')).success,
    true,
  );
  for (const docs of ['http://docs.example.com', 'javascript:alert(1)', 'data:text/html,x'])
    assert.equal(productSchema.safeParse(plugin(docs)).success, false, docs);
  assert.equal(
    listingSchema.safeParse({ ...template, docs: 'javascript:alert(1)' }).success,
    false,
  );
  const twice = productSchema.safeParse({
    ...knightcms,
    plugins: [
      { id: 'blueprints', name: 'Blueprints' },
      { id: 'blueprints', name: 'Blueprints again' },
    ],
  });
  assert.equal(twice.success, false);
  assert.match(twice.error.issues[0].message, /declared twice/);
});

test('a listing shows up to 3 MP4 videos, each with an optional poster, and may serve them', () => {
  const video = (path, poster) => ({ path, ...(poster ? { poster } : {}) });
  const parsed = listingSchema.parse({
    ...template,
    videos: [video('videos/tour.mp4', 'videos/tour.png'), video('videos/Setup.MP4')],
  });
  assert.deepEqual(parsed.videos, [
    video('videos/tour.mp4', 'videos/tour.png'),
    video('videos/Setup.MP4'),
  ]);
  assert.deepEqual(listingSchema.parse(template).videos, []);
  assert.deepEqual(
    listingFiles(parsed).filter((file) => file.startsWith('videos/')),
    ['videos/tour.mp4', 'videos/tour.png', 'videos/Setup.MP4'],
  );
  const four = ['a', 'b', 'c', 'd'].map((name) => video(`videos/${name}.mp4`));
  for (const videos of [
    four,
    [video('videos/tour.webm')],
    [video('../tour.mp4')],
    [{ ...video('videos/tour.mp4'), autoplay: true }],
  ])
    assert.equal(listingSchema.safeParse({ ...template, videos }).success, false);
  assert.equal(listingSchema.safeParse({ ...template, videos: four.slice(0, 3) }).success, true);
});

test('an item page lists its videos', () => {
  const withVideo = { ...template, version: '1.2.0', videos: [{ path: 'videos/tour.mp4' }] };
  const input = catalog();
  input.items[0] = { ...input.items[0], listings: [entry('1.2.0', withVideo)] };
  const detail = itemDetail(checkCatalog(input).catalog, 'knightcms/shop-returns');
  assert.deepEqual(detail.files.videos, [{ path: 'videos/tour.mp4' }]);
});

const manifest = (overrides = {}) => ({
  version: 1,
  pluginId: 'notes',
  declares: { notes: ['write', 'read'] },
  operations: [
    { id: 'notes.add', access: { permission: { notes: ['write'] } } },
    { id: 'notes.share', access: { permission: { notes: ['write'], members: ['read'] } } },
    { id: 'notes.feed', access: 'public' },
  ],
  unresolved: [],
  ...overrides,
});

test("a package's permissions come from its build: what it adds and what it checks", () => {
  assert.deepEqual(packagePermissions(manifest()), {
    permissions: {
      adds: { notes: ['read', 'write'] },
      checks: { members: ['read'], notes: ['write'] },
    },
  });
  assert.deepEqual(packagePermissions(manifest({ declares: {}, operations: [] })), {
    permissions: { adds: {}, checks: {} },
  });
  assert.match(
    packagePermissions(manifest({ unresolved: ['server/actions/archive.ts'] })).error,
    /could not read the permissions of server\/actions\/archive\.ts/,
  );
  for (const bad of [{}, manifest({ version: 2 }), manifest({ declares: { Notes: ['read'] } })])
    assert.match(packagePermissions(bad).error, /not a permission record/);
  assert.equal(
    samePermissions(
      { adds: { notes: ['write', 'read'] }, checks: {} },
      { adds: { notes: ['read', 'write'] }, checks: {} },
    ),
    true,
  );
  assert.equal(
    samePermissions({ adds: { notes: ['read'] }, checks: {} }, { adds: {}, checks: {} }),
    false,
  );
});

test('only a package lists permissions, and its item page shows them', () => {
  const permissions = { adds: { search: ['use'] }, checks: { search: ['use'] } };
  assert.deepEqual(listingSchema.parse({ ...plugin, permissions: { adds: {} } }).permissions, {
    adds: {},
    checks: {},
  });
  for (const value of [{ adds: { search: [] } }, { adds: {}, grants: {} }])
    assert.equal(listingSchema.safeParse({ ...plugin, permissions: value }).success, false);
  const input = catalog();
  input.items[1] = { ...input.items[1], listings: [entry('0.3.1', { ...plugin, permissions })] };
  const { catalog: resolved, issues } = checkCatalog(input);
  assert.deepEqual(issues, []);
  assert.deepEqual(itemDetail(resolved, 'bitakit/quick-search').permissions, permissions);
  assert.equal(itemDetail(resolved, 'knightcms/shop-returns').permissions, undefined);
  const onFile = catalog();
  onFile.items[0] = {
    ...onFile.items[0],
    listings: [entry('1.0.0', { ...template, permissions })],
  };
  assert.match(messages(onFile).join('\n'), /a file artifact has none/);
});

/** A build's `dist/plugin.slots.json` with what the package puts into slots. */
const slotRecord = (contributions) => ({
  version: 1,
  pluginId: 'aurora',
  definitions: [],
  unresolved: [],
  ...(contributions ? { contributions } : {}),
});

test('a package counts the replaceable parts it fills, read from its build', () => {
  assert.deepEqual(
    bitakitKinds.find((kind) => kind.id === 'bitakit.plugin').contains,
    [
      ...pluginParts,
      { id: 'themes', label: 'Themes' },
      { id: 'skills', label: 'Agent skills' },
    ].map(({ id, label }) => ({ id, label })),
  );
  assert.deepEqual(
    pluginContents.map(({ id }) => id),
    [...pluginParts.map(({ id }) => id), 'themes', 'skills'],
  );
  assert.deepEqual(
    packageContains(
      slotRecord([
        { slot: 'screen.not-found', file: 'ui/slots/screen.not-found.tsx' },
        { slot: 'layout.auth', key: 'split', file: 'ui/layouts/auth/split.tsx' },
        { slot: 'layout.app', key: 'rail', file: 'ui/layouts/app/rail.tsx' },
        { slot: 'layout.app', key: 'default', file: 'ui/layouts/app.tsx' },
        // Not a replaceable part: an ordinary slot and a family of the package's own.
        { slot: 'shell.header.end', file: 'ui/slots/shell.header.end.tsx' },
        { slot: 'layout.onboarding', key: 'default', file: 'ui/layouts/onboarding.tsx' },
      ]),
    ),
    {
      contains: [
        { id: 'layout.app', count: 2 },
        { id: 'layout.auth', count: 1 },
        { id: 'screen.not-found', count: 1 },
      ],
    },
  );
  // A build from before the list was recorded says nothing, so the package fills nothing.
  assert.deepEqual(packageContains(slotRecord()), { contains: [] });
  // The themes a package ships come from its provides record, after the parts.
  const provides = {
    version: 1,
    pluginId: 'aurora',
    themes: [
      { id: 'dawn', name: 'Dawn' },
      { id: 'dusk', name: 'Dusk' },
    ],
  };
  assert.deepEqual(
    packageContains(slotRecord([{ slot: 'layout.app', file: 'ui/layouts/app.tsx' }]), provides),
    {
      contains: [
        { id: 'layout.app', count: 1 },
        { id: 'themes', count: 2 },
      ],
    },
  );
  assert.deepEqual(packageContains(slotRecord(), { ...provides, themes: [] }), { contains: [] });
  // Its agent skills too, after the themes.
  assert.deepEqual(
    packageContains(slotRecord(), {
      ...provides,
      skills: [{ name: 'aurora-colors', description: 'Use when choosing Aurora colors.' }],
    }),
    {
      skills: [{ name: 'aurora-colors', description: 'Use when choosing Aurora colors.' }],
      contains: [
        { id: 'themes', count: 2 },
        { id: 'skills', count: 1 },
      ],
    },
  );
  assert.match(
    packageContains(slotRecord(), { version: 1 }).error,
    /dist\/plugin\.provides\.json is not a provides record/,
  );
  for (const bad of [null, {}, { version: 2 }, slotRecord([{ slot: '', file: 'a.tsx' }])])
    assert.match(packageContains(bad).error, /not a slot record/);
  assert.equal(
    sameContains(
      [
        { id: 'layout.auth', count: 1 },
        { id: 'layout.app', count: 2 },
      ],
      [
        { id: 'layout.app', count: 2 },
        { id: 'layout.auth', count: 1 },
      ],
    ),
    true,
  );
  assert.equal(
    sameContains([{ id: 'layout.app', count: 2 }], [{ id: 'layout.app', count: 1 }]),
    false,
  );
  assert.equal(sameContains([{ id: 'layout.app', count: 2 }], []), false);
});

test('a shell is a package that fills the frame: it is listed, suggested and chosen by command', () => {
  const shell = {
    ...plugin,
    id: 'bitakit/icon-rail-layout',
    title: 'Rail',
    contains: [{ id: 'layout.app', count: 2 }],
    artifact: { ...plugin.artifact, name: '@bitakit/icon-rail-layout' },
  };
  const input = catalog({
    categories: entry('categories.json', [
      { id: 'email', label: 'Email' },
      { id: 'shells', label: 'Shells' },
    ]),
    suggestions: entry('suggestions.json', {
      'email-templates.emails': 'email',
      'layout.app': 'shells',
    }),
  });
  input.items.push({ id: 'bitakit/icon-rail-layout', listings: [entry('0.3.1', shell)] });
  const { catalog: resolved, issues } = checkCatalog(input);
  assert.deepEqual(issues, []);
  assert.deepEqual(itemDetail(resolved, 'bitakit/icon-rail-layout').contains, [
    { id: 'layout.app', label: 'App frames', count: 2 },
  ]);
  assert.deepEqual(suggestCategories(shell.contains, resolved.suggestions), ['shells']);
  assert.deepEqual(
    findItems(resolved, { contains: ['layout.app'] }).items.map((item) => item.id),
    ['bitakit/icon-rail-layout'],
  );

  // A slot that is no replaceable part is not something a plugin listing counts.
  const other = catalog();
  other.items.push({
    id: 'bitakit/icon-rail-layout',
    listings: [entry('0.3.1', { ...shell, contains: [{ id: 'shell.header.end', count: 1 }] })],
  });
  assert.match(
    messages(other).join('\n'),
    /A "bitakit\.plugin" does not list the contents "shell\.header\.end"/,
  );

  assert.equal(chooseCommand(shell), 'npx bitakit shell use @bitakit/icon-rail-layout');
  assert.equal(
    chooseCommand({ ...shell, contains: [{ id: 'layout.auth', count: 3 }] }),
    'npx bitakit shell use @bitakit/icon-rail-layout --all',
  );
  assert.equal(
    chooseCommand({
      ...shell,
      contains: [
        { id: 'layout.app', count: 1 },
        { id: 'screen.not-found', count: 1 },
      ],
    }),
    'npx bitakit shell use @bitakit/icon-rail-layout --all',
  );
  assert.equal(
    chooseCommand({ ...plugin, contains: [] }),
    undefined,
    'a package that fills no part',
  );
  assert.equal(chooseCommand(template), undefined, 'not a package');
});

const page = {
  format: 'bitakit.page@1',
  id: 'knightcms/shop-returns',
  title: 'Returns for shops',
  summary: 'Return requests, rewritten on the website.',
  icon: 'icon.svg',
  images: ['screenshots/01-list.png'],
  videos: [{ path: 'videos/tour.mp4', poster: 'videos/tour.png' }],
  readme: 'README.md',
  docs: 'https://docs.example.com/returns',
};
const withPage = (value = page) => {
  const input = catalog();
  input.items[0] = { ...input.items[0], page: entry('page.json', value) };
  return input;
};

test('an item page record has the page fields of a listing and nothing else', () => {
  assert.equal(pageSchema.safeParse(page).success, true);
  for (const value of [
    { ...page, format: 'bitakit.page@2' },
    { ...page, version: '1.0.0' },
    { ...page, artifact: template.artifact },
    { ...page, title: '' },
    { ...page, docs: 'http://docs.example.com' },
    { ...page, videos: [{ path: 'videos/tour.webm' }] },
    { ...page, images: ['../outside.png'] },
  ])
    assert.equal(pageSchema.safeParse(value).success, false);
  assert.equal(typeof jsonSchemas().page, 'object');
  assert.deepEqual(pageFiles(pageSchema.parse(page)), [
    'README.md',
    'icon.svg',
    'screenshots/01-list.png',
    'videos/tour.mp4',
    'videos/tour.png',
  ]);
  // The page a version came with: its listing's page fields, without its facts.
  const listing = listingSchema.parse({ ...template, cover: 'cover.png', images: ['a.png'] });
  assert.deepEqual(listingPage(listing), {
    format: 'bitakit.page@1',
    id: 'knightcms/shop-returns',
    title: 'Shop returns',
    summary: 'Return requests with emails and a workflow.',
    cover: 'cover.png',
    images: ['a.png'],
    videos: [],
  });
  assert.equal(pageSchema.safeParse(listingPage(listing)).success, true);
});

test("an item's own page is what lists and item pages show, at every version", () => {
  const { catalog: resolved, issues } = checkCatalog(withPage());
  assert.deepEqual(issues, []);
  const [card] = findItems(resolved, { q: 'rewritten' }).items;
  assert.equal(card.title, 'Returns for shops');
  assert.equal(card.summary, 'Return requests, rewritten on the website.');
  assert.deepEqual(card.media, { icon: 'icon.svg', cover: 'screenshots/01-list.png' });
  // The words of the version's own page no longer find it.
  assert.deepEqual(findItems(resolved, { q: 'emails and a workflow' }).items, []);
  for (const version of [undefined, '1.0.0']) {
    const detail = itemDetail(resolved, 'knightcms/shop-returns', version);
    assert.equal(detail.title, 'Returns for shops');
    assert.equal(detail.docs, 'https://docs.example.com/returns');
    assert.deepEqual(detail.files, {
      readme: 'README.md',
      icon: 'icon.svg',
      images: ['screenshots/01-list.png'],
      videos: [{ path: 'videos/tour.mp4', poster: 'videos/tour.png' }],
    });
    // The facts stay the version's.
    assert.equal(detail.version, version ?? '1.2.0');
    assert.equal(detail.artifact.path, 'shop-returns.json');
    assert.deepEqual(detail.contains, [
      { id: 'email-templates.emails', label: 'Emails', count: 2 },
    ]);
  }
  // An item without a page shows its newest version's page fields, as before.
  assert.equal(itemDetail(resolved, 'bitakit/quick-search').title, 'Quick Search');
  assert.equal(
    itemDetail(checkCatalog(catalog()).catalog, 'knightcms/shop-returns').title,
    'Shop returns',
  );
});

test('a page with problems is left out, and the item shows its version', () => {
  const shown = (input) => itemDetail(checkCatalog(input).catalog, 'knightcms/shop-returns').title;
  const other = withPage({ ...page, id: 'knightcms/other' });
  assert.match(messages(other).join('\n'), /The page belongs to "knightcms\/other"/);
  assert.equal(shown(other), 'Shop returns');
  // One address serves a version's files and the page's, so a page cannot take the artifact's.
  const taken = withPage({ ...page, images: ['shop-returns.json'] });
  assert.match(
    messages(taken).join('\n'),
    /"shop-returns\.json" is the file of version 1\.2\.0; a page cannot use its path/,
  );
  assert.equal(shown(taken), 'Shop returns');
  const broken = withPage({ ...page, summary: '' });
  assert.equal(checkCatalog(broken).issues[0].source, 'page.json');
  assert.equal(shown(broken), 'Shop returns');
});

test('install steps: a package, one that fills app parts, a starter and an Instant item', () => {
  const item = (extra) => ({
    id: 'acme/audit-log',
    version: '0.2.0',
    latest: '0.2.0',
    title: 'Audit log',
    product: { id: '*', name: 'Every BitaKit app' },
    kind: { installWay: 'build' },
    artifact: { type: 'npm', name: '@acme/audit-log', version: '0.2.0' },
    contains: [],
    needs: { plugins: [], setup: [] },
    ...extra,
  });

  const plugin = installSteps(
    item({
      permissions: { adds: { audit: ['read', 'export'] }, checks: {} },
      needs: { plugins: [{ id: 'better-auth', name: 'Better Auth' }], setup: ['An SMTP sender'] },
    }),
  );
  assert.equal(plugin.type.label, 'Package');
  assert.deepEqual(plugin.commands, [
    'npm install @acme/audit-log@0.2.0',
    'npx @bitakit/cli@latest setup @acme/audit-log',
  ]);
  assert.deepEqual(plugin.permissions, ['audit: read, export']);
  assert.deepEqual(plugin.steps, [
    'It needs these plugins in the app: Better Auth (better-auth).',
    'Add it to your app: npm install @acme/audit-log@0.2.0',
    'Write what it needs into your app: npx @bitakit/cli@latest setup @acme/audit-log (it publishes its operations, lets owner and admin use it and adds its files; it changes nothing you have).',
    'Set it up: An SMTP sender',
    "Check in your app's roles.ts who may use it: audit: read, export.",
    'Build and deploy your app.',
  ]);
  // A listing cannot tell that a package exposes operations, so one that says nothing is set up
  // too; a look, a theme or agent skills need it only for a permission they add.
  assert.equal(setupCommand(item({})), 'npx @bitakit/cli@latest setup @acme/audit-log');
  const look = { contains: [{ id: 'layout.app', count: 1 }] };
  assert.equal(setupCommand(item(look)), undefined);
  assert.equal(
    setupCommand(item({ ...look, permissions: { adds: { audit: ['read'] }, checks: {} } })),
    'npx @bitakit/cli@latest setup @acme/audit-log',
  );

  const set = installSteps(
    item({
      artifact: { type: 'npm', name: '@bitakit/floating-layout-set', version: '0.2.0' },
      contains: [
        { id: 'layout.app', count: 2 },
        { id: 'layout.auth', count: 1 },
      ],
    }),
  );
  assert.deepEqual(set.commands, [
    'npm install @bitakit/floating-layout-set@0.2.0',
    'npx bitakit shell use @bitakit/floating-layout-set --all',
  ]);
  assert.match(set.steps.join('\n'), /several variants, the command names them/);

  // A theme package: installed like any package, then chosen by people, never applied by itself.
  const theme = installSteps(
    item({
      artifact: { type: 'npm', name: '@acme/ocean-theme', version: '0.2.0' },
      contains: [{ id: 'themes', count: 2 }],
    }),
  );
  assert.deepEqual(theme.commands, ['npm install @acme/ocean-theme@0.2.0']);
  assert.deepEqual(theme.steps.slice(-2), [
    'Build and deploy your app.',
    'Choose one of its themes under Settings → Themes; it is offered there, not applied by itself.',
  ]);
  assert.doesNotMatch(theme.steps.join('\n'), /variants/);

  // A package with agent skills: installing does not copy them; one command does.
  const skills = installSteps(
    item({
      artifact: { type: 'npm', name: '@acme/billing-skills', version: '1.0.0' },
      contains: [{ id: 'skills', count: 1 }],
    }),
  );
  assert.equal(copySkillsCommand, 'npx bitakit init --update-agent-files');
  assert.deepEqual(skills.commands, [
    'npm install @acme/billing-skills@1.0.0',
    'npx bitakit init --update-agent-files',
  ]);
  assert.deepEqual(skills.steps.slice(-2), [
    'Copy its agent skill for coding agents: npx bitakit init --update-agent-files (into .agents/skills and .claude/skills; a copy you edited is kept).',
    'Build and deploy your app.',
  ]);

  const starter = installSteps(item({ id: 'acme/shop', kind: { installWay: 'create' } }));
  assert.deepEqual(starter.commands, [
    'npm create @bitakit/app@latest shop -- --starter acme/shop',
  ]);

  const instant = (product) =>
    installSteps(
      item({ product, kind: { installWay: 'in-app' }, artifact: { type: 'file', path: 'x.json' } }),
    ).steps[0];
  assert.equal(
    instant({ id: 'knightcms', name: 'KnightCMS' }),
    'Open Marketplace in your KnightCMS app.',
  );
  assert.equal(
    instant({ id: '*', name: 'Every BitaKit app' }),
    'Open Marketplace in your BitaKit app.',
  );
});

test('a publisher filter lists only its items; the API names the filter and the profile', async () => {
  const resolved = checkCatalog(catalog()).catalog;
  const all = findItems(resolved, { starters: true }).items;
  const publisher = all[0].publisher;
  const own = findItems(resolved, { starters: true, publisher }).items;
  assert.ok(own.length > 0);
  assert.ok(own.every((card) => card.publisher === publisher));
  assert.deepEqual(findItems(resolved, { publisher: 'nobody' }).items, []);
  const { apiPaths, createCatalogClient } = await import('../dist/index.js');
  assert.equal(apiPaths.items({ publisher: 'acme', q: 'x' }), '/v1/items?publisher=acme&q=x');
  assert.equal(apiPaths.publisher('acme'), '/v1/publishers/acme');
  const asked = [];
  const client = createCatalogClient({
    url: 'https://marketplace.example',
    fetch: async (url) => {
      asked.push(String(url));
      return new Response(JSON.stringify({ publisher: { id: 'acme' } }), { status: 200 });
    },
  });
  assert.equal((await client.publisher('acme')).publisher.id, 'acme');
  assert.deepEqual(asked, ['https://marketplace.example/v1/publishers/acme']);
});

test('downloads and skill descriptors survive filtering and item inspection', () => {
  const skill = { name: 'guide-sales', description: 'Prepare an invoice' };
  const source = catalog();
  source.items.push({
    id: 'demo/sales',
    listings: [
      entry('sales', {
        ...plugin,
        id: 'demo/sales',
        skills: [skill],
        contains: [{ id: 'skills', count: 1 }],
      }),
    ],
  });
  const result = checkCatalog(source);
  assert.deepEqual(result.issues, []);
  const downloads = findItems(result.catalog, { artifact: ['file'] });
  assert.ok(downloads.items.length);
  assert.ok(downloads.items.every((item) => !item.package));
  const found = findItems(result.catalog, {
    artifact: ['npm'],
    contains: ['skills'],
    q: 'invoice',
  });
  assert.deepEqual(
    found.items.map((item) => item.id),
    ['demo/sales'],
  );
  assert.deepEqual(itemDetail(result.catalog, 'demo/sales').skills, [skill]);
  const steps = installSteps({
    ...itemDetail(result.catalog, template.id),
    needs: { plugins: [{ id: 'workflows' }], setup: ['Choose a workspace.'] },
  }).steps;
  assert.match(steps[1], /workflows/);
  assert.match(steps[2], /only if available/);
  assert.equal(steps[3], 'Choose a workspace.');
});
