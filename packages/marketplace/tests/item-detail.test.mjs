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
// The picture row and the viewer (Embla) observe sizes and media queries; jsdom has neither.
class Quiet {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= Quiet;
globalThis.IntersectionObserver ??= Quiet;
window.matchMedia ??= () => ({
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
});
globalThis.matchMedia ??= window.matchMedia;
window.requestAnimationFrame ??= globalThis.requestAnimationFrame;
window.cancelAnimationFrame ??= (id) => clearTimeout(id);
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

async function mount(t, item, props = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(
      h(ItemDetail, { item, back: { href: '/marketplace', label: 'Marketplace' }, ...props }),
    ),
  );
  return container;
}
const press = (element) =>
  act(async () => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
      element.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true }));
  });
// jsdom does not apply `inert`, so a hidden bar's button is skipped here as a browser skips it.
const button = (root, name) =>
  [...root.querySelectorAll('button')].find(
    (entry) => !entry.closest('[inert]') && entry.textContent.trim() === name,
  );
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

const pictured = (readme) => {
  const { catalog, issues } = checkCatalog({
    products: [],
    kindDecisions: entry('kinds.json', {}),
    categories: entry('categories.json', [{ id: 'shells', label: 'App layouts' }]),
    suggestions: entry('suggestions.json', {}),
    items: [
      {
        id: 'bitakit/icon-rail-layout',
        listings: [
          entry('0.3.1', {
            ...listing([{ id: 'layout.app', count: 1 }]),
            cover: 'screenshots/wide.png',
            images: ['screenshots/dark.png', 'screenshots/phone.png'],
          }),
        ],
      },
    ],
  });
  assert.deepEqual(issues, []);
  return { ...itemDetail(catalog, 'bitakit/icon-rail-layout'), readme };
};

test('a README table renders as a table that scrolls sideways when it is wide', async (t) => {
  const page = await mount(
    t,
    pictured('# Rail\n\n| Slot | Content |\n| --- | --- |\n| `shell.brand` | The logo |\n'),
  );
  const table = page.querySelector('table');
  assert.ok(table, 'the table renders');
  assert.equal(table.parentElement.className, 'overflow-x-auto');
  assert.deepEqual(
    [...table.querySelectorAll('tr')].map((row) => row.textContent),
    ['SlotContent', 'shell.brandThe logo'],
  );
  assert.ok(!page.textContent.includes('| Slot |'), 'no pipes left as text');
});

test('a preview picture opens at full size, the others an arrow away', async (t) => {
  const page = await mount(t, pictured(null));
  const open = page.querySelector('button[aria-label="Rail, picture 2 of 3: show at full size"]');
  assert.ok(open, 'each picture is a button');
  open.focus();
  await press(open);
  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog, 'the viewer opens');
  assert.equal(dialog.querySelector('h2').textContent, 'Rail');
  assert.equal(dialog.querySelector('p').textContent, 'Picture 2 of 3');
  assert.deepEqual(
    [...dialog.querySelectorAll('img')].map((image) => image.getAttribute('alt')),
    ['Rail, picture 1 of 3', 'Rail, picture 2 of 3', 'Rail, picture 3 of 3'],
  );
  await act(async () => {
    dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  assert.equal(document.querySelector('[role="dialog"]'), null, 'Escape closes it');
  // Radix moves focus back one task after the viewer closes.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  assert.equal(document.activeElement, open, 'focus returns to the picture that opened it');
});

test('related items follow as a row of up to ten cards with See all; the report control ends Information', async (t) => {
  const item = pictured(null);
  const others = Array.from({ length: 12 }, (_, index) => ({
    ...item,
    id: `bitakit/layout-${String(index + 2).padStart(2, '0')}`,
    title: `Layout ${index + 2}`,
  }));
  const page = await mount(t, item, {
    report: h('button', { type: 'button' }, 'Report a problem'),
    related: { title: 'More in App layouts', href: '/?category=shells', items: others },
  });
  const information = page.querySelector('section[aria-label="Information"]');
  assert.equal(information.lastElementChild.textContent, 'Report a problem');
  const related = page.querySelector('section[aria-label="More in App layouts"]');
  assert.ok(related, 'the related section renders');
  assert.equal(page.querySelector('article').lastElementChild, related, 'it is the last section');
  const row = related.querySelector('[aria-roledescription="carousel"]');
  assert.ok(row, 'the cards are a row that scrolls sideways');
  const links = [...row.querySelectorAll('a')].map((link) => link.getAttribute('href'));
  assert.equal(links.length, 10, 'at most ten');
  assert.deepEqual(links.slice(0, 2), ['/bitakit/layout-02', '/bitakit/layout-03']);
  assert.equal(related.querySelector('a').textContent, 'See all');
  assert.equal(related.querySelector('a').getAttribute('href'), '/?category=shells');
  assert.ok(button(row, 'Next slide') && button(row, 'Previous slide'), 'arrows move the row');
});

test('a bar with the way back, the name and the main button appears once the head scrolls away', async (t) => {
  // Record the observers so the test can say the head has left the screen.
  const observers = [];
  const original = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    constructor(callback, options) {
      this.callback = callback;
      this.options = options;
      this.targets = [];
      observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    unobserve() {}
    disconnect() {}
  };
  t.after(() => {
    globalThis.IntersectionObserver = original;
  });
  const page = await mount(t, pictured(null));
  const bar = page.querySelector('[data-shown]');
  assert.ok(bar, 'the bar is there');
  assert.equal(bar.getAttribute('data-shown'), 'false');
  assert.ok(bar.hasAttribute('inert'), 'hidden, it is neither read nor focused');
  const head = page.querySelector('header');
  const watcher = observers.find((observer) => observer.targets.includes(head));
  assert.ok(watcher, 'the head is watched');
  const scroll = (top, isIntersecting) =>
    act(async () => watcher.callback([{ isIntersecting, boundingClientRect: { top } }], watcher));
  await scroll(-300, false);
  assert.equal(bar.getAttribute('data-shown'), 'true');
  assert.equal(bar.hasAttribute('inert'), false);
  assert.equal(bar.querySelector('a').getAttribute('href'), '/marketplace');
  assert.equal(bar.querySelector('a').getAttribute('aria-label'), 'Marketplace');
  assert.ok(bar.textContent.includes('Rail'), 'it names the item');
  assert.ok(button(bar, 'Install'), 'it has the main button');
  assert.equal(bar.querySelector('[aria-label="More options"]'), null, 'but not the menu');
  await scroll(200, true);
  assert.equal(bar.getAttribute('data-shown'), 'false', 'it hides when the head is back');
});

test('without related items there is no section', async (t) => {
  const page = await mount(t, pictured(null), {
    related: { title: 'More in App layouts', items: [] },
  });
  assert.equal(page.querySelector('section[aria-label="More in App layouts"]'), null);
});
