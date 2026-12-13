import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvasSession } from '@bitakit/canvas';
import { workflowCanvasView } from '../dist/index.js';

test('Canvas follows the workflow draft and selection without disclosing block inputs', () => {
  const session = createCanvasSession();
  const block = { id: 'one', definition: 'notify', values: { recipient: 'private' } };
  let view = { version: 3, graph: { blocks: [block], links: [] } };
  let selected = null;
  const release = session.attach(workflowCanvasView('tab', 'flow', () => ({ view, selected })));
  const before = session.inspect();
  assert.equal(before.editor, 'workflows');
  assert.equal(before.documentId, 'flow');
  assert.equal(before.selection, null);
  selected = 'one';
  const step = session.inspect();
  assert.equal(step.revision, before.revision);
  assert.deepEqual(step.selection, { id: 'one', kind: 'block', label: 'notify' });
  assert.doesNotMatch(JSON.stringify(step), /private|recipient/);
  assert.deepEqual(
    step.operations.map((op) => op.id),
    ['insertStep', 'withValues', 'removeStep'],
  );
  view = { version: 4, graph: { blocks: [], links: [] } };
  const changed = session.inspect();
  assert.equal(changed.version, 4);
  assert.equal(changed.selection, null);
  assert.ok(changed.revision > step.revision);
  release();
  assert.equal(session.inspect(), null);
});
