import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, settle } from './support.mjs';
import { createElement as h } from 'react';
import { createMemorySettingsStorage, definePlugin, layoutSlots } from '@bitakit/core';
import { BitaKitRuntimeProvider } from '@bitakit/ui';
import { AppShell, ErrorPage, NotFoundPage, shellPlaces, shellPlugin } from '../dist/index.js';
import { LayoutSettings } from '../dist/ui/settings/layout.js';
import { renderToStaticMarkup } from 'react-dom/server';

/** A page plugin whose pages name layout families; layouts render around `[data-page]`. */
const pages = definePlugin({
  id: 'pages',
  ui: {
    pages: [
      { path: '/login', component: () => null, layout: 'auth' },
      { path: '/docs', component: () => null },
    ],
  },
});
/** A page in a family only some tests declare; startup rejects it elsewhere. */
const welcome = definePlugin({
  id: 'welcome',
  ui: { pages: [{ path: '/welcome', component: () => null, layout: 'onboarding' }] },
});
const frame = (name) =>
  function Frame({ children }) {
    return h('section', { 'data-frame': name }, children);
  };

function setup({ plugins = [], app = [], families = [], choose } = {}) {
  const config = {
    slots: layoutSlots(families),
    plugins: [shellPlugin(), pages, ...plugins],
    ui: { slots: app },
    ...(choose ? { choose } : {}),
  };
  const services = { 'settings.storage': createMemorySettingsStorage() };
  return (pathname, content) =>
    h(BitaKitRuntimeProvider, { config, services, actionOptions: { pathname } }, content);
}
const page = h('p', { 'data-page': '' }, 'Page');

test('Shell defaults: auth and error families center the page without navigation', async () => {
  const tree = setup();
  const view = await mount(tree('/login', h(AppShell, null, page)));
  try {
    await settle();
    const c = view.container;
    assert.ok(c.querySelector('[data-shell-layout="auth"] [data-page]'));
    assert.equal(c.querySelector('[data-slot="sidebar"]'), null);

    await view.render(tree('/anything', h(AppShell, { layout: 'error' }, page)));
    assert.ok(c.querySelector('[data-shell-layout="error"] [data-page]'));
  } finally {
    await view.unmount();
  }
});

test('a page that lists layouts joins the first family the app has', async () => {
  // A package's sign-in page, as Better Auth UI declares it: Shell's sign-in frame where it
  // exists, the normal frame elsewhere.
  const signIn = definePlugin({
    id: 'sign-in',
    ui: {
      pages: [
        { path: '/auth/sign-in', component: () => null, layout: ['auth', 'app'] },
        { path: '/auth/kiosk', component: () => null, layout: ['kiosk', 'app'] },
      ],
    },
  });
  const tree = setup({ plugins: [signIn] });
  const view = await mount(tree('/auth/sign-in', h(AppShell, null, page)));
  try {
    await settle();
    const c = view.container;
    assert.ok(c.querySelector('[data-shell-layout="auth"] [data-page]'));
    assert.equal(c.querySelector('[data-slot="sidebar"]'), null);

    // No `kiosk` family in this app: the page keeps the normal frame.
    await view.render(tree('/auth/kiosk', h(AppShell, null, page)));
    await settle();
    assert.equal(c.querySelector('[data-shell-layout="auth"]'), null);
    assert.ok(c.querySelector('[data-slot="sidebar"]'));
    assert.ok(c.querySelector('[data-page]'));
  } finally {
    await view.unmount();
  }
});

test('a layout file replaces the default; the app’s own file wins over a plugin', async () => {
  const brand = definePlugin({
    id: 'brand',
    ui: { slots: [{ slot: 'layout.auth', component: frame('brand'), key: 'default' }] },
  });
  let tree = setup({ plugins: [brand] });
  let view = await mount(tree('/login', h(AppShell, null, page)));
  try {
    await settle();
    assert.ok(view.container.querySelector('[data-frame="brand"] [data-page]'));
  } finally {
    await view.unmount();
  }
  tree = setup({
    plugins: [brand],
    app: [{ slot: 'layout.auth', component: frame('mine'), key: 'default' }],
  });
  view = await mount(tree('/login', h(AppShell, null, page)));
  try {
    await settle();
    assert.ok(view.container.querySelector('[data-frame="mine"] [data-page]'));
    assert.equal(view.container.querySelector('[data-frame="brand"]'), null);
  } finally {
    await view.unmount();
  }
});

test('layout.app replaces the whole frame; other pages keep their families', async () => {
  const tree = setup({ app: [{ slot: 'layout.app', component: frame('dock'), key: 'default' }] });
  const view = await mount(tree('/docs', h(AppShell, null, page)));
  try {
    await settle();
    const c = view.container;
    assert.ok(c.querySelector('[data-shell-layout="app"] [data-frame="dock"] [data-page]'));
    assert.equal(c.querySelector('[data-slot="sidebar"]'), null, 'no built-in sidebar');
    await view.render(tree('/login', h(AppShell, null, page)));
    assert.ok(c.querySelector('[data-shell-layout="auth"] [data-page]'));
  } finally {
    await view.unmount();
  }
});

test('a replaced frame shows what the app handed to AppShell: brand, account and header', async () => {
  // A frame of its own receives only the page; the parts carry the app's nodes into it.
  function Dock({ children }) {
    return h(
      'section',
      { 'data-frame': 'dock' },
      h('header', null, h(AppShell.Brand), h(AppShell.Header), h(AppShell.Account)),
      children,
    );
  }
  function Split({ children }) {
    return h('section', { 'data-frame': 'split' }, h(AppShell.Brand), children);
  }
  const tree = setup({
    app: [
      { slot: 'layout.app', component: Dock, key: 'default' },
      { slot: 'layout.auth', component: Split, key: 'default' },
    ],
  });
  const handed = {
    brand: h('b', { 'data-brand': '' }, 'Acme'),
    account: h('button', { 'data-account': '' }, 'Ada'),
    header: h('span', { 'data-header': '' }, 'Projects'),
  };
  const view = await mount(tree('/docs', h(AppShell, handed, page)));
  try {
    await settle();
    const c = view.container;
    for (const part of ['brand', 'header', 'account'])
      assert.equal(c.querySelectorAll(`[data-frame="dock"] header [data-${part}]`).length, 1, part);
    assert.ok(c.querySelector('[data-frame="dock"] [data-page]'));
    // The sign-in frame gets the brand the same way.
    await view.render(tree('/login', h(AppShell, handed, page)));
    assert.equal(c.querySelectorAll('[data-frame="split"] [data-brand]').length, 1);
    assert.equal(c.querySelector('[data-account]'), null, 'a frame shows only what it places');
  } finally {
    await view.unmount();
  }
  // Without anything handed in, the parts render nothing.
  const bare = await mount(tree('/docs', h(AppShell, null, page)));
  try {
    await settle();
    assert.equal(bare.container.querySelector('[data-frame="dock"] header').childNodes.length, 0);
  } finally {
    await bare.unmount();
  }
});

test('a frame names the bar it draws, and Settings offers no Navigation choice for it', async () => {
  const trigger = '[data-sidebar="trigger"]';
  function Bars({ children }) {
    return h(
      'section',
      { 'data-frame': 'bars' },
      h('div', { 'data-bar': 'navbar' }, h(AppShell.TopBar, { layout: 'navbar' })),
      h('div', { 'data-bar': 'sidebar' }, h(AppShell.TopBar, { layout: 'sidebar' })),
      h('div', { 'data-bar': 'setting' }, h(AppShell.TopBar)),
      children,
    );
  }
  const settings = h('div', { 'data-settings': '' }, h(LayoutSettings));
  const fields = (view) => view.container.querySelector('[data-settings]').textContent;
  const own = setup({ app: [{ slot: 'layout.app', component: Bars, key: 'default' }] });
  let view = await mount(own('/docs', h(AppShell, null, settings)));
  try {
    await settle();
    const c = view.container;
    assert.equal(c.querySelector(`[data-bar="navbar"] ${trigger}`), null);
    assert.ok(c.querySelector(`[data-bar="sidebar"] ${trigger}`));
    assert.ok(c.querySelector(`[data-bar="setting"] ${trigger}`), 'the setting is sidebar');
    assert.match(fields(view), /Content width/);
    assert.doesNotMatch(
      fields(view),
      /Navigation/,
      'no choice: the frame follows the app’s options',
    );
  } finally {
    await view.unmount();
  }
  // Shell's own frame keeps the choice.
  view = await mount(setup()('/docs', h(AppShell, null, settings)));
  try {
    await settle();
    assert.match(fields(view), /Navigation/);
    assert.match(fields(view), /Content width/);
  } finally {
    await view.unmount();
  }
});

test('shellPlaces names slots that exist', async () => {
  const tree = setup();
  let runtime;
  function Probe() {
    return null;
  }
  const { useBitaKit } = await import('@bitakit/ui');
  function Read() {
    runtime = useBitaKit().runtime;
    return h(Probe);
  }
  const view = await mount(tree('/docs', h(Read)));
  try {
    await settle();
    for (const family of ['app', 'auth'])
      for (const id of shellPlaces[family].slots) assert.ok(runtime.slots.has(id), id);
    assert.deepEqual([...shellPlaces.app.parts], ['brand', 'account']);
    assert.deepEqual([...shellPlaces.auth.parts], [], 'sign-in shows none of the app frame nodes');
  } finally {
    await view.unmount();
  }
});

test('a custom family renders its variant, chosen in configuration when there are several', async () => {
  const variants = [
    { slot: 'layout.onboarding', component: frame('steps'), key: 'steps' },
    { slot: 'layout.onboarding', component: frame('tour'), key: 'tour' },
  ];
  const original = console.error;
  const errors = [];
  console.error = (message) => errors.push(String(message));
  let view;
  try {
    // Two variants and no choice: the app frame renders the page and the conflict is reported.
    view = await mount(
      setup({ families: ['onboarding'], app: variants, plugins: [welcome] })(
        '/welcome',
        h(AppShell, null, page),
      ),
    );
    await settle();
    assert.ok(view.container.querySelector('[data-shell-layout="sidebar"] main [data-page]'));
    assert.match(
      errors.join('\n'),
      /Slot "layout\.onboarding" has several candidates \(app:steps, app:tour\)/,
    );
  } finally {
    console.error = original;
    await view?.unmount();
  }
  view = await mount(
    setup({
      families: ['onboarding'],
      app: variants,
      plugins: [welcome],
      choose: { 'layout.onboarding': 'tour' },
    })('/welcome', h(AppShell, null, page)),
  );
  try {
    await settle();
    assert.ok(view.container.querySelector('[data-frame="tour"] [data-page]'));
  } finally {
    await view.unmount();
  }
});

test('an unknown family names the files that would add it', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      mount(setup()('/docs', h(AppShell, { layout: 'kiosk' }, page))),
      /no layout family "kiosk"\. Add src\/layouts\/kiosk\.tsx/,
    );
  } finally {
    console.error = original;
  }
});

test('screens: page states render a replacement when one exists, and work without a runtime', async () => {
  const markup = renderToStaticMarkup(h(NotFoundPage));
  assert.match(markup, /Page not found/, 'standalone, without BitaKit');

  let reset = 0;
  const Oops = ({ payload }) =>
    h('button', { 'data-oops': '', onClick: () => payload.reset?.() }, 'Oops');
  const tree = setup({
    app: [
      { slot: 'screen.not-found', component: () => h('p', { 'data-lost': '' }, 'Lost?') },
      { slot: 'screen.error', component: Oops },
    ],
  });
  const view = await mount(
    tree('/docs', h('div', null, h(NotFoundPage), h(ErrorPage, { reset: () => reset++ }))),
  );
  try {
    await settle();
    const c = view.container;
    assert.ok(c.querySelector('[data-lost]'));
    assert.doesNotMatch(c.textContent, /Page not found/);
    c.querySelector('[data-oops]').click();
    assert.equal(reset, 1, 'the error screen receives reset');
  } finally {
    await view.unmount();
  }
});
