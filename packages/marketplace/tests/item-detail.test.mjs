import './dom.mjs';
// The dialog (Radix) dispatches events on DOM nodes and reads DOM classes and window functions as
// globals; the shared jsdom setup defines only the document.
globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
for (const name of Object.getOwnPropertyNames(window)) {
  if (name in globalThis) continue;
  const value = window[name];
  globalThis[name] =
    typeof value === 'function' && /^[a-z]/.test(name) ? value.bind(window) : value;
}
globalThis.requestAnimationFrame ??= (callback) => setTimeout(callback, 0);
globalThis.cancelAnimationFrame ??= (id) => clearTimeout(id);
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { checkCatalog, itemDetail } from '../dist/index.js';
import { ItemDetail } from '../dist/ui/components/index.js';

const entry = (source, value) => ({ source, value });
const listing = (contains) => ({
  format: 'bitakit.listing@1',
  id: 'bitakit/icon-rail-layout',
  version: '0.3.1',
  kind: 'bitakit.plugin',
  product: { id: '*' },
  title: 'Rail',
  summary: 'A frame with an icon rail.',
  contains,
  artifact: {
    type: 'npm',
    name: '@bitakit/icon-rail-layout',
    version: '0.3.1',
    integrity: 'sha512-abc=',
  },
});
const pageData = (contains, install) => {
  const { catalog, issues } = checkCatalog({
    products: [],
    kindDecisions: entry('kinds.json', {}),
    categories: entry('categories.json', []),
    suggestions: entry('suggestions.json', {}),
    items: [{ id: 'bitakit/icon-rail-layout', listings: [entry('0.3.1', listing(contains))] }],
  });
  assert.deepEqual(issues, []);
  return { ...itemDetail(catalog, 'bitakit/icon-rail-layout'), readme: null, install };
};

async function mount(t, item) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(h(ItemDetail, { item, back: { href: '/marketplace', label: 'Marketplace' } })),
  );
  return container;
}
const press = (element) =>
  act(async () => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
      element.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true }));
  });
const button = (root, name) =>
  [...root.querySelectorAll('button')].find((entry) => entry.textContent.trim() === name);
const steps = () =>
  [...document.querySelectorAll('[role="dialog"] ol > li')].map((entry) =>
    entry.textContent.replace(/\s+/g, ' ').trim(),
  );

test("a shell's Install dialog adds the command that chooses it, between installing and building", async (t) => {
  const page = await mount(t, pageData([{ id: 'layout.app', count: 1 }]));
  await press(button(page, 'Install'));
  assert.deepEqual(steps(), [
    'Add it to your app:npm install @bitakit/icon-rail-layout@0.3.1',
    'Choose it for your app:npx bitakit shell use @bitakit/icon-rail-layout',
    'Build and deploy your app.',
  ]);
  const copies = [...document.querySelectorAll('[role="dialog"] ol button')].map((entry) =>
    entry.getAttribute('aria-label'),
  );
  assert.deepEqual(copies, ['Copy the command', 'Copy the command that chooses it']);
});

test('a set is chosen in every part it fills, and variants are named by the command', async (t) => {
  const page = await mount(
    t,
    pageData([
      { id: 'layout.app', count: 2 },
      { id: 'layout.auth', count: 1 },
    ]),
  );
  await press(button(page, 'Install'));
  assert.deepEqual(steps(), [
    'Add it to your app:npm install @bitakit/icon-rail-layout@0.3.1',
    'Choose it for your app:npx bitakit shell use @bitakit/icon-rail-layout --allWhere it offers several variants, the command names them.',
    'Build and deploy your app.',
  ]);
});

test('a package that fills no part keeps its two steps', async (t) => {
  const page = await mount(t, pageData([]));
  await press(button(page, 'Install'));
  assert.deepEqual(steps(), [
    'Add it to your app:npm install @bitakit/icon-rail-layout@0.3.1',
    'Build and deploy your app.',
  ]);
});
