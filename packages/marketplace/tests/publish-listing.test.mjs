import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  completeListing,
  defaultMarketplaceUrl as cliMarketplaceUrl,
  namedFiles,
  pageOf,
  readMarketplaceFolder,
} from '@bitakit/cli';
import {
  defaultMarketplaceUrl,
  listingFiles,
  listingPage,
  listingSchema,
  pageFiles,
  pageSchema,
} from '../dist/index.js';

// `bitakit publish` cannot depend on this package (it needs React and @bitakit/ui), so the CLI
// writes listings without the schema. These tests are the link between the two: what the CLI
// writes from a plugin package is a valid `bitakit.listing@1`.

const integrity = `sha512-${'a'.repeat(86)}==`;
const manifest = (bitakit = {}, extra = {}) => ({
  name: '@acme/price-field',
  version: '1.2.0',
  description: 'A price field with a currency.',
  homepage: 'https://example.com/price-field',
  bitakit: { plugin: './plugin', id: 'price-field', ...bitakit },
  ...extra,
});

/** A plugin package on disk with a full `marketplace/` folder. */
async function packageOnDisk(t, typed) {
  const root = await mkdtemp(path.join(tmpdir(), 'bitakit-publish-listing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = {
    'README.md': '# Price field\n',
    'marketplace/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'marketplace/cover.png': 'cover',
    'marketplace/screenshots/01-list.png': 'one',
    'marketplace/screenshots/02-editor.webp': 'two',
    'marketplace/videos/tour.mp4': 'video',
    'marketplace/videos/tour.jpg': 'poster',
    'marketplace/videos/setup.mp4': 'video',
    ...(typed ? { 'marketplace/listing.json': JSON.stringify(typed) } : {}),
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

test('the CLI and the package name the same marketplace', () => {
  assert.equal(cliMarketplaceUrl, defaultMarketplaceUrl);
});

test('the listing bitakit publish writes from a package is a valid listing', async (t) => {
  const root = await packageOnDisk(t);
  const folder = await readMarketplaceFolder(root);
  const value = manifest({
    title: 'Price field',
    memberOf: ['knightcms'],
    dependencies: ['content-builder'],
  });
  const { listing, issues } = completeListing({
    typed: folder.typed,
    manifest: value,
    metadata: value.bitakit,
    pluginId: 'price-field',
    media: folder.media,
    id: 'acme/price-field',
    integrity,
  });
  assert.deepEqual(issues, []);
  const parsed = listingSchema.parse(listing);
  assert.equal(parsed.kind, 'bitakit.plugin');
  assert.deepEqual(parsed.product, { id: 'knightcms', range: '*' });
  assert.deepEqual(parsed.videos, [
    { path: 'videos/setup.mp4' },
    { path: 'videos/tour.mp4', poster: 'videos/tour.jpg' },
  ]);
  assert.deepEqual(parsed.needs, { plugins: [{ id: 'content-builder' }], setup: [] });
  // The files the CLI uploads are the files the format says a listing names.
  assert.deepEqual(namedFiles(listing), [...new Set(listingFiles(parsed))]);
  // Every named file has a place on disk.
  for (const file of namedFiles(listing)) assert.ok(folder.files.has(file), file);

  // The page the CLI hands in for a published version is the format's page of that listing.
  const page = pageSchema.parse(pageOf(listing));
  assert.deepEqual(page, listingPage(parsed));
  assert.deepEqual(namedFiles(pageOf(listing)), pageFiles(page));
});

test('a package without a marketplace folder still gives a valid listing', async () => {
  const value = manifest();
  const { listing, issues } = completeListing({
    manifest: value,
    metadata: value.bitakit,
    pluginId: 'price-field',
    media: { images: [], videos: [] },
    id: 'acme/price-field',
    integrity,
  });
  assert.deepEqual(issues, []);
  const parsed = listingSchema.parse(listing);
  assert.deepEqual(parsed.product, { id: '*', range: '*' });
  assert.equal(parsed.title, 'Price field');
  assert.equal(parsed.docs, 'https://example.com/price-field');
  assert.deepEqual(listingFiles(parsed), []);
  // A page without pictures or text is a valid page too.
  assert.deepEqual(pageSchema.parse(pageOf(listing)), listingPage(parsed));
});

test('fields typed in marketplace/listing.json reach the schema as they are', async (t) => {
  const root = await packageOnDisk(t, {
    id: 'acme/prices',
    title: 'Prices',
    product: { id: 'knightcms', range: '>=0.3.0 <1.0.0' },
    needs: { plugins: [{ id: 'content-builder', range: '^0.3.0' }], setup: ['Add a currency.'] },
    contains: [{ id: 'content-builder.fields', count: 1 }],
    extends: ['content-builder'],
    docs: 'https://example.com/prices',
  });
  const folder = await readMarketplaceFolder(root);
  const value = manifest();
  const { listing, issues } = completeListing({
    typed: folder.typed,
    manifest: value,
    metadata: value.bitakit,
    pluginId: 'price-field',
    media: folder.media,
    integrity,
  });
  assert.deepEqual(issues, []);
  const parsed = listingSchema.parse(listing);
  assert.equal(parsed.id, 'acme/prices');
  assert.equal(parsed.product.range, '>=0.3.0 <1.0.0');
  assert.deepEqual(parsed.extends, ['content-builder']);

  // What the CLI does not know is kept, so the schema is the one that refuses it.
  const unknown = completeListing({
    typed: { id: 'acme/prices', category: 'fields' },
    manifest: value,
    metadata: value.bitakit,
    pluginId: 'price-field',
    media: { images: [], videos: [] },
    integrity,
  });
  assert.equal(listingSchema.safeParse(unknown.listing).success, false);
});
