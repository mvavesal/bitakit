import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvasSession } from '@bitakit/canvas';
import { emailCanvasView } from '../dist/canvas.js';

test('Canvas reads the open email, follows native changes and exposes no delivery actions', () => {
  const canvas = createCanvasSession();
  const email = { locale: '', document: { subject: 'Unsaved subject' }, selected: '' };
  let selected = null;
  const session = { snapshot: () => email, selection: { get: () => selected } };
  const close = canvas.attach(
    emailCanvasView(session, { viewId: 'panel', documentId: 'welcome', version: 4, locale: 'en' }),
  );
  const first = canvas.inspect();
  assert.equal(first.locale, 'en');
  assert.equal(first.editor, 'email-designer');
  assert.equal(first.selection, null);
  assert.deepEqual(first.operations.map(({ id }) => id).sort(), [
    'add',
    'document',
    'duplicate',
    'move',
    'rebuild',
    'remove',
    'update',
    'zone',
  ]);
  assert.ok(!JSON.stringify(first).includes('Unsaved subject'));
  selected = { id: 'title', kind: 'heading', label: 'Title' };
  email.locale = 'de';
  email.document = { subject: 'Entwurf' };
  const second = canvas.inspect();
  assert.equal(second.locale, 'de');
  assert.equal(second.version, 4);
  assert.equal(second.selection.id, 'title');
  assert.ok(second.revision > first.revision);
  close();
  assert.equal(canvas.inspect(), null);
});
