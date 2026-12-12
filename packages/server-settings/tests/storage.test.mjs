import assert from 'node:assert/strict';
import test from 'node:test';
import { createRuntime, definePlugin, getService, settingsStorage } from '@bitakit/core';
import storage from '../dist/services/storage.js';

/** The browser part on a runtime: `stored` is what the server keeps (key → value); calls are recorded. */
async function browser({ served, stored = {}, startingValues, refuses = false }) {
  const calls = [];
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const operation = String(url).split('/api/rpc/')[1];
    const input = JSON.parse(init.body);
    calls.push([operation, input]);
    if (refuses) return Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 });
    if (operation.endsWith('load'))
      return Response.json({
        data: Object.fromEntries(
          input.keys.map((key) => [key, { value: stored[key], writable: true }]),
        ),
      });
    if (operation.endsWith('save')) stored[input.key] = input.value;
    else delete stored[input.key];
    return Response.json({ data: { value: stored[input.key], writable: true } });
  };
  const operations = [
    'load',
    'save',
    'reset',
    'organization.load',
    'organization.save',
    'organization.reset',
  ];
  const runtime = createRuntime({
    plugins: [definePlugin({ id: 'server-settings', services: { storage } })],
    configOverrides: startingValues ? { 'server-settings': { startingValues } } : {},
    ...(served
      ? {
          remote: {
            endpoint: 'http://app.test/api/rpc',
            operations: operations.map((name) => `server-settings.${name}`),
          },
        }
      : {}),
  });
  const dispose = runtime.mount();
  await runtime.ready;
  return {
    calls,
    settings: getService(runtime.services, settingsStorage),
    close() {
      dispose();
      globalThis.fetch = fetchBefore;
    },
  };
}
const person = { scope: 'user', userId: 'alice' };

test('a setting starts with the app’s value while nothing is stored; a stored value and a choice win', async () => {
  const app = await browser({
    served: true,
    stored: { 'demo.size': 'large' },
    startingValues: { 'shell.contentWidth': 'full', 'demo.size': 'small' },
  });
  try {
    assert.equal((await app.settings.load('shell.contentWidth', person)).value, 'full');
    assert.equal((await app.settings.load('demo.size', person)).value, 'large');
    assert.equal((await app.settings.load('demo.other', person)).value, undefined);
    const many = await app.settings.loadMany([
      { key: 'shell.contentWidth', context: person },
      { key: 'demo.size', context: person },
    ]);
    assert.deepEqual(
      [many['shell.contentWidth'].value, many['demo.size'].value],
      ['full', 'large'],
    );
    // Nothing was written by reading: the starting value is no stored value.
    assert.ok(app.calls.every(([operation]) => operation === 'server-settings.load'));
    await app.settings.save('shell.contentWidth', 'contained', person);
    assert.equal((await app.settings.load('shell.contentWidth', person)).value, 'contained');
    assert.equal((await app.settings.reset('shell.contentWidth', person)).value, 'full');
    // Before sign-in and for this device the value stays in the browser, with the same start.
    assert.equal((await app.settings.load('shell.contentWidth', { scope: 'user' })).value, 'full');
    assert.equal(
      (await app.settings.load('shell.contentWidth', { scope: 'device' })).value,
      'full',
    );
  } finally {
    app.close();
  }
});

test('without published operations every value stays in the browser, and nothing is called', async () => {
  const warn = console.warn;
  const warnings = [];
  console.warn = (message) => warnings.push(String(message));
  const app = await browser({ served: false });
  try {
    await app.settings.save('demo.size', 'large', person);
    assert.equal((await app.settings.load('demo.size', person)).value, 'large');
    assert.deepEqual(app.calls, []);
    assert.match(warnings.join('\n'), /server\.publish/);
  } finally {
    console.warn = warn;
    app.close();
  }
});

test('a refused request for many settings is not repeated key by key; this browser answers', async () => {
  const app = await browser({
    served: true,
    refuses: true,
    startingValues: { 'demo.size': 'medium' },
  });
  try {
    const many = await app.settings.loadMany([
      { key: 'demo.size', context: person },
      { key: 'demo.color', context: person },
      { key: 'demo.shape', context: person },
    ]);
    assert.equal(app.calls.length, 1, 'one request, however many settings');
    assert.equal(many['demo.size'].value, 'medium');
    assert.equal(many['demo.color'].value, undefined);
    assert.deepEqual(Object.keys(many).sort(), ['demo.color', 'demo.shape', 'demo.size']);
  } finally {
    app.close();
  }
});
