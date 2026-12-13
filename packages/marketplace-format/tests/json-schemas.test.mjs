import assert from 'node:assert/strict';
import test from 'node:test';
import {
  jsonSchemas,
  pictureSizeNames,
  sceneNamePattern,
  shotIds,
} from '@bitakit/marketplace-format';

const schemas = jsonSchemas();

test('every file record has a JSON Schema (draft 2020-12)', () => {
  assert.deepEqual(Object.keys(schemas), [
    'listing',
    'page',
    'product',
    'categories',
    'itemRecord',
    'suggestions',
    'kindDecisions',
    'publisherTrust',
    'shots',
    'provides',
  ]);
  for (const [name, schema] of Object.entries(schemas)) {
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema', name);
    // Plain data: a tool outside TypeScript gets it as JSON.
    assert.deepEqual(JSON.parse(JSON.stringify(schema)), schema, name);
  }
  assert.equal(schemas.categories.type, 'array');
});

test("the scene list schema: strict, with the standard's shots and step words", () => {
  const { shots } = schemas;
  assert.equal(shots.type, 'object');
  assert.equal(shots.additionalProperties, false, 'a misspelled field is an error');
  assert.deepEqual(Object.keys(shots.properties), ['$schema', 'scenes']);
  const scene = shots.properties.scenes.items;
  assert.equal(scene.additionalProperties, false);
  assert.deepEqual(Object.keys(scene.properties), [
    'name',
    'path',
    'caption',
    'steps',
    'shots',
    'fullPage',
    'keepToasts',
  ]);
  // What a writer must give: the input side of the schema, so defaults are not required.
  assert.deepEqual(scene.required, ['name', 'path']);
  assert.equal(scene.properties.name.pattern, sceneNamePattern.source);
  assert.deepEqual(scene.properties.shots.items.enum, [...shotIds]);
  assert.equal(scene.properties.shots.minItems, 1);
  const steps = scene.properties.steps.items.anyOf;
  assert.deepEqual(
    steps.map((step) => Object.keys(step.properties)),
    [['click'], ['fill'], ['press'], ['waitFor']],
  );
  for (const step of steps) assert.equal(step.additionalProperties, false);
  assert.deepEqual(Object.keys(steps[0].properties.click.properties), [
    'role',
    'name',
    'text',
    'label',
    'testId',
    'exact',
  ]);
  assert.ok(steps[1].properties.fill.required.includes('value'));
  for (const size of pictureSizeNames)
    assert.ok(scene.properties.shots.items.enum.includes(`${size}-dark`), size);
});

test('the build record schema: lenient, version 1', () => {
  const { provides } = schemas;
  assert.equal(provides.type, 'object');
  assert.notEqual(provides.additionalProperties, false, 'a newer build may add fields');
  assert.deepEqual(provides.required, ['version', 'pluginId']);
  assert.equal(provides.properties.version.const, 1);
  assert.deepEqual(Object.keys(provides.properties), [
    'version',
    'pluginId',
    'pages',
    'settingsPage',
    'settingsPath',
    'actions',
    'services',
    'settings',
    'configs',
    'slots',
    'events',
    'operations',
    'themes',
    'skills',
    'extensions',
    'unresolved',
  ]);
  assert.deepEqual(Object.keys(provides.properties.slots.properties), ['defines', 'fills']);
});

test('the listing and page schemas stay strict and versioned', () => {
  assert.equal(schemas.listing.additionalProperties, false);
  assert.equal(schemas.listing.properties.format.const, 'bitakit.listing@1');
  assert.equal(schemas.page.additionalProperties, false);
  assert.equal(schemas.page.properties.format.const, 'bitakit.page@1');
  for (const field of ['title', 'summary', 'icon', 'cover', 'images', 'videos', 'readme', 'docs'])
    for (const record of ['listing', 'page'])
      assert.ok(schemas[record].properties[field], `${record}.${field}`);
  assert.equal(schemas.listing.properties.videos.maxItems, 3);
  assert.deepEqual(Object.keys(schemas.listing.properties.needs.properties), ['plugins', 'setup']);
});
