import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSession } from '../dist/index.js';
const view = {
  editor: 'notes',
  viewId: 'panel',
  documentId: 'intro',
  operations: [{ id: 'add', label: 'Add a note' }],
};
const state = () => ({
  draft: { title: 'private' },
  locale: 'en',
  version: 7,
  selection: { id: 'one', kind: 'note', label: 'First' },
});

test('the foreground draft stays private and selection alone does not change its revision', () => {
  const canvas = createCanvasSession();
  const data = state();
  assert.equal(canvas.inspect(), null);
  const close = canvas.attach({ ...view, read: () => data });
  const first = canvas.inspect();
  assert.equal(first.version, 7);
  assert.equal(first.selection.id, 'one');
  assert.equal(JSON.stringify(first).includes('private'), false);
  first.selection.id = 'not the editor';
  first.operations.pop();
  assert.equal(canvas.inspect().selection.id, 'one');
  assert.equal(canvas.inspect().operations.length, 1);
  data.selection = null;
  assert.equal(canvas.inspect().selection, null);
  assert.equal(canvas.inspect().revision, first.revision);
  data.draft = {};
  const next = canvas.inspect();
  assert.ok(next.revision > first.revision);
  data.locale = 'de';
  assert.ok(canvas.inspect().revision > next.revision);
  close();
  assert.equal(canvas.inspect(), null);
});
test('stale cleanup, closing twice and stopping a runtime cannot leak a view', () => {
  const canvas = createCanvasSession();
  const same = { ...view, read: state };
  const old = canvas.attach(same);
  const current = canvas.attach(same);
  old();
  old();
  assert.equal(canvas.inspect().documentId, 'intro');
  canvas.stop();
  current();
  assert.equal(canvas.inspect(), null);
  assert.throws(() => canvas.attach(same), /stopped/);
});

test('discovery exposes the typed service and teardown releases an open editor', async () => {
  const { createRuntime, getService } = await import('@bitakit/core');
  const { canvasSession } = await import('../dist/index.js');
  const { default: plugin } = await import('../dist/plugin.js');
  const runtime = createRuntime({ plugins: [plugin()] });
  const cleanup = runtime.mount();
  const client = getService(runtime.services, canvasSession);
  client.attach({ ...view, read: state });
  assert.equal(client.inspect().viewId, 'panel');
  await cleanup();
  assert.equal(client.inspect(), null);
});
