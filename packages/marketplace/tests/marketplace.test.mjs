import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkCatalog,
  findProducts,
  productDetail,
  jsonSchemas,
  kindSchema,
  listingSchema,
  appSchema,
  suggestCategories,
} from '../dist/index.js';

const knightcms = {
  format: 'bitakit.app@1',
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
  app: { id: 'knightcms', range: '>=0.1 <1' },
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
  app: { id: '*' },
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
  apps: [entry('apps/knightcms/app.json', knightcms)],
  kindDecisions: entry('kinds.json', { 'knightcms.template': 'approved' }),
  categories: entry('categories.json', [
    { id: 'email', label: 'Email' },
    { id: 'old', label: 'Old', archived: true },
  ]),
  suggestions: entry('suggestions.json', { 'email-templates.emails': 'email' }),
  products: [
    {
      id: 'knightcms/shop-returns',
      record: entry('products/knightcms/shop-returns/product.json', { categories: ['email'] }),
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
      ['knightcms.template', 'knightcms', 'approved'],
    ],
  );
  assert.deepEqual(
    result.products[0].listings.map((listing) => listing.version),
    ['1.2.0', '1.0.0'],
  );
  assert.deepEqual(result.products[1].record, { categories: [], featured: false, hidden: false });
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
    appSchema.safeParse({
      ...knightcms,
      kinds: [{ ...knightcms.kinds[0], id: 'other.template' }],
    }).success,
    false,
  );
});

test('a kind needs the super admin before its products are listed', () => {
  const input = catalog({ kindDecisions: undefined });
  assert.ok(messages(input).includes('Kind "knightcms.template" is proposed, not approved.'));
  assert.equal(checkCatalog(input).catalog.products[0].listings.length, 0);
});

test('the kind follows the artifact', () => {
  const npmTemplate = { ...template, artifact: plugin.artifact };
  const foreignFormat = {
    ...template,
    artifact: { ...template.artifact, format: 'other.thing@1' },
  };
  const products = (listing) => [{ id: 'knightcms/shop-returns', listings: [entry('x', listing)] }];
  assert.ok(
    messages(catalog({ products: products(npmTemplate) })).includes(
      'A "knightcms.template" installs in the app; it cannot be an npm package.',
    ),
  );
  assert.ok(
    messages(catalog({ products: products(foreignFormat) })).includes(
      'Format "other.thing@1" is not a "knightcms.template" format.',
    ),
  );
});

test('references to apps, contents and categories are checked', () => {
  const products = [
    {
      id: 'knightcms/shop-returns',
      record: entry('product.json', { categories: ['old', 'missing'] }),
      listings: [
        entry('x', {
          ...template,
          app: { id: '*' },
          contains: [{ id: 'shop.apps', count: 1 }],
        }),
      ],
    },
  ];
  assert.deepEqual(messages(catalog({ products })), [
    'Category "old" is archived.',
    'Unknown category "missing".',
    'A "knightcms.template" works only with "knightcms".',
    'A "knightcms.template" does not list the contents "shop.apps".',
  ]);
  assert.deepEqual(
    messages(
      catalog({
        suggestions: entry('s.json', { 'shop.apps': 'email', 'email-templates.emails': 'old' }),
      }),
    ),
    ['No kind lists the contents "shop.apps".', '"old" is not an active category.'],
  );
});

test('one format belongs to one kind, and ids stay unique', () => {
  const copy = {
    ...knightcms,
    id: 'other',
    kinds: [{ ...knightcms.kinds[0], id: 'other.template' }],
  };
  assert.deepEqual(
    messages(catalog({ apps: [entry('a', knightcms), entry('b', copy), entry('c', knightcms)] })),
    [
      'App "knightcms" is declared twice.',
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
    findProducts(checkCatalog(input).catalog).products.map((card) => [card.publisher, card.trust]);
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
    productDetail(checkCatalog(official).catalog, 'knightcms/shop-returns').trust,
    'official',
  );
  for (const value of [{ acme: 'verified' }, { Acme: 'official' }])
    assert.equal(messages(catalog({ publisherTrust: entry('publisher trust', value) })).length, 1);
});

test('JSON Schemas are exported for tools outside TypeScript', () => {
  const schemas = jsonSchemas();
  assert.equal(schemas.listing.properties.format.const, 'bitakit.listing@1');
  assert.ok(schemas.listing.required.includes('artifact'));
  assert.equal(schemas.app.additionalProperties, false);
  assert.deepEqual(schemas.publisherTrust.additionalProperties.enum, ['official', 'community']);
});
