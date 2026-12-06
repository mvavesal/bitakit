// Shell's own frame in every variant the Layout settings offer: each one shows every common
// place once, follows the app's configured defaults and keeps the page mounted while it changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, settle, click } from './support.mjs';
import { createElement as h, act } from 'react';
import { createMemorySettingsStorage, defineAction, definePlugin, defineSlot } from '@bitakit/core';
import { BitaKitRuntimeProvider, useBitaKit } from '@bitakit/ui';
import { SidebarProvider } from '@bitakit/ui/components';
import {
  AppShell,
  shellPlaces,
  shellPlugin,
  useShellFrame,
  useShellNavigation,
  useShellParts,
} from '../dist/index.js';
import { LayoutSettings } from '../dist/ui/settings/layout.js';
import { parseShellOptions } from '../dist/options.js';

const place = (name) => () => h('span', { 'data-place': name }, name);
/** The component places every frame shows; navigation and toolbar take Actions instead. */
const componentPlaces = shellPlaces.app.slots.filter(
  (slot) => slot !== 'shell.navigation' && slot !== 'shell.toolbar',
);
const Icon = () => h('svg', { 'data-icon': '' });
const features = definePlugin({
  id: 'features',
  actions: {
    home: defineAction({ title: 'Home', href: '/', slots: ['shell.navigation'], order: 1 }),
    inbox: defineAction({
      title: 'Inbox',
      href: '/inbox',
      icon: Icon,
      badge: 3,
      slots: ['shell.navigation'],
      order: 2,
    }),
    tool: defineAction({ title: 'Tool', slots: ['shell.toolbar'], execute() {} }),
  },
  ui: {
    slots: componentPlaces.map((slot) => ({ slot, component: place(slot) })),
    pages: [{ path: '/inbox', component: () => null }],
  },
});

function setup({ options, stored = {}, plugins = [], app = [] } = {}) {
  const config = { plugins: [shellPlugin(options), features, ...plugins], ui: { slots: app } };
  const services = { 'settings.storage': createMemorySettingsStorage(stored) };
  let runtime;
  function Probe() {
    runtime = useBitaKit().runtime;
    return null;
  }
  const tree = (content, pathname = '/inbox') =>
    h(BitaKitRuntimeProvider, { config, services, actionOptions: { pathname } }, h(Probe), content);
  return { tree, runtime: () => runtime };
}
const handed = {
  brand: h('b', { 'data-brand': '' }, 'Acme'),
  account: h('button', { 'data-account': '' }, 'Ada'),
  header: h('h1', null, 'Inbox'),
};
const choose = (runtime, values) =>
  act(async () => {
    for (const [key, value] of Object.entries(values)) await runtime.settings.set(key, value);
  });
const count = (scope, selector) => scope.querySelectorAll(selector).length;
/** Whether `first` comes before `second` in the document. */
const before = (first, second) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
const titles = (nav) => [...nav.querySelectorAll('a')].map((a) => a.textContent);

/** What every variant of Shell's frame shows, whatever its shape. */
function assertCommonPlaces(c, label) {
  for (const slot of componentPlaces)
    assert.equal(count(c, `[data-place="${slot}"]`), 1, `${label}: ${slot}`);
  assert.equal(count(c, '[data-brand]'), 1, `${label}: brand`);
  assert.equal(count(c, '[data-account]'), 1, `${label}: account`);
  const navigation = c.querySelectorAll('nav[aria-label="Main navigation"]');
  assert.equal(navigation.length, 1, `${label}: navigation`);
  assert.deepEqual(titles(navigation[0]), ['Home', 'Inbox3'], `${label}: links`);
  assert.equal(
    navigation[0].querySelector('a[aria-current="page"]').getAttribute('href'),
    '/inbox',
    `${label}: current page`,
  );
  const toolbar = c.querySelector('[role="group"][aria-label="App actions"]');
  assert.deepEqual(
    [...toolbar.querySelectorAll('button')].map((button) => button.textContent),
    ['Tool'],
    `${label}: toolbar`,
  );
  assert.equal(count(c, 'main [data-page]'), 1, `${label}: page`);
}

test('every sidebar variant shows every common place once and keeps the page mounted', async () => {
  const { tree, runtime } = setup();
  const view = await mount(tree(h(AppShell, handed, h('input', { 'data-page': '' }))));
  try {
    await settle();
    const c = view.container;
    const page = c.querySelector('[data-page]');
    page.value = 'Unsaved';
    const variants = [
      [{}, { variant: 'inset', side: 'left' }],
      [{ 'shell.sidebar': 'floating' }, { variant: 'floating', side: 'left' }],
      [{ 'shell.sidebar': 'classic' }, { variant: 'sidebar', side: 'left' }],
      [{ 'shell.sidebarSide': 'right' }, { variant: 'sidebar', side: 'right' }],
      [{ 'shell.sidebar': 'inset' }, { variant: 'inset', side: 'right' }],
      [{ 'shell.sidebarCollapse': 'icons' }, { variant: 'inset', side: 'right', icons: true }],
      [{ 'shell.sidebarSide': 'left' }, { variant: 'inset', side: 'left', icons: true }],
    ];
    for (const [values, expected] of variants) {
      await choose(runtime(), values);
      const label = JSON.stringify(expected);
      assertCommonPlaces(c, label);
      assert.equal(c.querySelector('[data-shell-layout]').dataset.shellLayout, 'sidebar');
      const sidebar = c.querySelector('[data-slot="sidebar"]');
      assert.equal(sidebar.dataset.variant, expected.variant, label);
      assert.equal(sidebar.dataset.side, expected.side, label);
      // The brand and account are the sidebar's; the page title sits in the bar.
      assert.ok(sidebar.querySelector('[data-slot="sidebar-header"] [data-brand]'), label);
      assert.ok(sidebar.querySelector('[data-slot="sidebar-footer"] [data-account]'), label);
      // The sidebar stays first in the document on both sides; only the row is reversed.
      const main = c.querySelector('main[data-slot="sidebar-inset"]');
      assert.ok(before(sidebar, main), `${label}: the navigation is read first`);
      assert.equal(sidebar.nextElementSibling, main, `${label}: the inset follows its sidebar`);
      // The trigger is at the bar's edge next to the sidebar it opens.
      const bar = main.querySelector('header');
      const trigger = bar.querySelector('[data-slot="sidebar-trigger"]');
      assert.equal(count(bar, '[data-slot="sidebar-trigger"]'), 1, label);
      assert.equal(
        before(trigger, bar.querySelector('h1')),
        expected.side === 'left',
        `${label}: trigger side`,
      );
      assert.equal(
        count(sidebar, '[data-slot="sidebar-rail"]'),
        expected.icons ? 1 : 0,
        `${label}: only a sidebar that collapses to icons has a rail`,
      );
      assert.equal(c.querySelector('[data-page]'), page, `${label}: the page stays mounted`);
      assert.equal(page.value, 'Unsaved');
    }
  } finally {
    await view.unmount();
  }
});

test('a sidebar collapsed to icons keeps every title and marks entries without an icon', async () => {
  const { tree, runtime } = setup({ stored: { 'shell.sidebarCollapse': 'icons' } });
  const view = await mount(tree(h(AppShell, handed, h('p', { 'data-page': '' }))));
  try {
    await settle();
    const c = view.container;
    const sidebar = () => c.querySelector('[data-slot="sidebar"]');
    assert.equal(sidebar().dataset.state, 'expanded');
    const [home, inbox] = sidebar().querySelectorAll('nav a');
    // The title stays the entry's text; the letter of an entry without an icon is drawn by CSS.
    assert.equal(home.textContent, 'Home');
    assert.equal(home.querySelector('[data-initial]').dataset.initial, 'H');
    assert.equal(home.querySelector('[data-initial]').getAttribute('aria-hidden'), 'true');
    assert.equal(count(inbox, '[data-initial]'), 0, 'an icon needs no letter');
    assert.ok(inbox.querySelector('[data-icon]'));

    await click(c.querySelector('[data-slot="sidebar-trigger"]'));
    assert.equal(sidebar().dataset.state, 'collapsed');
    assert.equal(sidebar().dataset.collapsible, 'icon');
    assert.deepEqual(titles(sidebar().querySelector('nav')), ['Home', 'Inbox3']);
    assert.ok(c.querySelector('[data-place="shell.brand"]'), 'the brand stays in the icon rail');

    // The rail at the sidebar's edge opens it again.
    await click(sidebar().querySelector('[data-slot="sidebar-rail"]'));
    assert.equal(sidebar().dataset.state, 'expanded');

    // Without icons the collapsed sidebar leaves the screen.
    await choose(runtime(), { 'shell.sidebarCollapse': 'hidden' });
    await click(c.querySelector('[data-slot="sidebar-trigger"]'));
    assert.equal(sidebar().dataset.collapsible, 'offcanvas');
    assert.equal(count(sidebar(), '[data-initial]'), 0);
  } finally {
    await view.unmount();
  }
});

test('every navigation bar style shows every common place once and keeps the page mounted', async () => {
  const { tree, runtime } = setup({ stored: { 'shell.layout': 'navbar' } });
  const view = await mount(tree(h(AppShell, handed, h('input', { 'data-page': '' }))));
  try {
    await settle();
    const c = view.container;
    const page = c.querySelector('[data-page]');
    const frame = c.querySelector('[data-shell-layout]');
    for (const style of ['inline', 'stacked', 'centered', 'inline']) {
      await choose(runtime(), { 'shell.navbar': style });
      assertCommonPlaces(c, style);
      assert.equal(frame.dataset.shellLayout, 'navbar');
      assert.equal(count(c, '[data-slot="sidebar"]'), 0, style);
      const bar = frame.querySelector(':scope > header');
      const nav = c.querySelector('nav[aria-label="Main navigation"]');
      const row = frame.querySelector(':scope > [data-shell-navigation-row]');
      // The brand starts the bar and the account ends it in every style.
      assert.ok(bar.querySelector('[data-brand]'), style);
      assert.ok(bar.querySelector('[data-account]'), style);
      assert.ok(before(bar.querySelector('[data-brand]'), bar.querySelector('[data-account]')));
      // Phones open the same links from the bar's menu button in every style.
      assert.equal(count(bar, 'button[aria-label="Toggle navigation"]'), 1, style);
      assert.equal(count(bar, 'h1'), 0, 'the page title belongs to the sidebar bar');
      if (style === 'stacked') {
        assert.ok(row.contains(nav), 'the links have a row of their own');
        assert.equal(bar.contains(nav), false);
        assert.equal(bar.nextElementSibling, row, 'directly under the bar');
      } else {
        assert.equal(row === null, true, style);
        assert.ok(bar.contains(nav), style);
        assert.equal(nav.hasAttribute('data-shell-centered'), style === 'centered', style);
        // Inline, the links follow the brand; centered, they sit in the bar's middle region.
        assert.equal(
          nav.parentElement === bar.querySelector('[data-brand]').parentElement,
          style === 'inline',
          style,
        );
        if (style === 'centered')
          assert.equal(
            nav.parentElement,
            bar.querySelector('[data-place="shell.header.center"]').parentElement,
          );
      }
      assert.equal(c.querySelector('[data-page]'), page, `${style}: the page stays mounted`);
    }
  } finally {
    await view.unmount();
  }
});

test('the app sets the frame people start with, and their own choice wins', async () => {
  const options = { frame: { navigation: 'navbar', navbar: 'stacked', sidebar: 'floating' } };
  let seen;
  function Frame() {
    seen = useShellFrame();
    return null;
  }
  // Nothing stored: the app's frame.
  let { tree, runtime } = setup({ options });
  let view = await mount(tree(h(AppShell, handed, h(Frame))));
  try {
    await settle();
    const c = view.container;
    assert.equal(c.querySelector('[data-shell-layout]').dataset.shellLayout, 'navbar');
    assert.ok(c.querySelector('[data-shell-navigation-row] nav'));
    assert.deepEqual(seen, {
      navigation: 'navbar',
      sidebar: 'floating',
      sidebarSide: 'left',
      sidebarCollapse: 'hidden',
      navbar: 'stacked',
    });
    // Switching to the sidebar uses the app's sidebar style, which nobody chose yet.
    await choose(runtime(), { 'shell.layout': 'sidebar' });
    assert.equal(c.querySelector('[data-slot="sidebar"]').dataset.variant, 'floating');
  } finally {
    await view.unmount();
  }
  // A stored choice wins over the app's default.
  ({ tree } = setup({
    options,
    stored: { 'shell.layout': 'sidebar', 'shell.sidebar': 'classic' },
  }));
  view = await mount(tree(h(AppShell, handed, h(Frame))));
  try {
    await settle();
    const sidebar = view.container.querySelector('[data-slot="sidebar"]');
    assert.equal(sidebar.dataset.variant, 'sidebar');
    assert.equal(seen.navigation, 'sidebar');
  } finally {
    await view.unmount();
  }
});

test('userChoice: false fixes the frame: stored choices are ignored and Settings offers none', async () => {
  const settings = h('div', { 'data-settings': '' }, h(LayoutSettings));
  const { tree, runtime } = setup({
    options: { frame: { navigation: 'navbar', navbar: 'centered', userChoice: false } },
    // Left over from a time when people could choose.
    stored: { 'shell.layout': 'sidebar', 'shell.navbar': 'stacked', 'shell.sidebarSide': 'right' },
  });
  const view = await mount(tree(h(AppShell, handed, settings)));
  try {
    await settle();
    const c = view.container;
    const assertFixed = () => {
      assert.equal(c.querySelector('[data-shell-layout]').dataset.shellLayout, 'navbar');
      assert.equal(count(c, '[data-slot="sidebar"]'), 0);
      assert.ok(c.querySelector('header nav[data-shell-centered]'));
      assert.equal(count(c, '[data-shell-navigation-row]'), 0);
    };
    assertFixed();
    const text = c.querySelector('[data-settings]').textContent;
    for (const label of ['Navigation', 'Sidebar style', 'Sidebar side', 'Collapsed sidebar'])
      assert.doesNotMatch(text, new RegExp(label), label);
    for (const label of ['Content width', 'Density', 'Notification position'])
      assert.match(text, new RegExp(label), label);
    // A value written anyway (an old client, another device) changes nothing.
    await choose(runtime(), { 'shell.layout': 'sidebar' });
    assertFixed();
  } finally {
    await view.unmount();
  }
});

test('the Layout page offers the choices of the navigation in use', async () => {
  const settings = h('div', { 'data-settings': '' }, h(LayoutSettings));
  const { tree, runtime } = setup();
  const view = await mount(tree(h(AppShell, handed, settings)));
  try {
    await settle();
    const text = () => view.container.querySelector('[data-settings]').textContent;
    const sidebarFields = ['Sidebar style', 'Sidebar side', 'Collapsed sidebar'];
    for (const label of ['Navigation', ...sidebarFields, 'Content width'])
      assert.match(text(), new RegExp(label), label);
    assert.doesNotMatch(text(), /Navigation bar style/);
    // Each field shows the value in use; the options open from it.
    assert.match(text(), /Sidebar styleInsetSidebar sideLeftCollapsed sidebarHidden/);

    await choose(runtime(), { 'shell.layout': 'navbar' });
    assert.match(text(), /Navigation bar style/);
    assert.match(text(), /Navigation bar styleOne row/);
    await choose(runtime(), { 'shell.navbar': 'stacked' });
    assert.match(text(), /Navigation bar styleTwo rows/);
    for (const label of sidebarFields) assert.doesNotMatch(text(), new RegExp(label), label);
    assert.match(text(), /Content width/);
  } finally {
    await view.unmount();
  }
});

test('a frame of its own names what its parts draw, whatever the settings say', async () => {
  function Rail({ children }) {
    return h(
      'section',
      { 'data-frame': 'rail' },
      h(AppShell.Sidebar, {
        variant: 'floating',
        side: 'right',
        collapse: 'icons',
        header: h(AppShell.Brand),
        footer: h(AppShell.Account),
      }),
      h(
        AppShell.Content,
        { topBar: h(AppShell.TopBar, { layout: 'sidebar', sidebarSide: 'right' }) },
        children,
      ),
    );
  }
  function Bar({ children }) {
    return h(
      'section',
      { 'data-frame': 'bar' },
      h(AppShell.TopBar, { layout: 'navbar', navbar: 'stacked', brand: h(AppShell.Brand) }),
      h(AppShell.Content, null, children),
    );
  }
  for (const [Frame, check] of [
    [
      Rail,
      (c) => {
        const sidebar = c.querySelector('[data-slot="sidebar"]');
        assert.deepEqual([sidebar.dataset.variant, sidebar.dataset.side], ['floating', 'right']);
        assert.ok(sidebar.querySelector('[data-slot="sidebar-rail"]'));
        const bar = c.querySelector('main header');
        assert.equal(
          before(
            bar.querySelector('[data-place="shell.header.end"]'),
            bar.querySelector('[data-slot="sidebar-trigger"]'),
          ),
          true,
          'the trigger is at the end, beside the sidebar on the right',
        );
      },
    ],
    [
      Bar,
      (c) => {
        assert.equal(count(c, '[data-slot="sidebar"]'), 0);
        assert.ok(c.querySelector('[data-shell-navigation-row] nav'));
      },
    ],
  ]) {
    const { tree, runtime } = setup({
      app: [{ slot: 'layout.app', component: Frame, key: 'default' }],
    });
    const view = await mount(tree(h(AppShell, handed, h('p', { 'data-page': '' }))));
    try {
      await settle();
      const c = view.container;
      assert.equal(c.querySelector('[data-shell-layout]').dataset.shellLayout, 'app');
      check(c);
      // Settings the frame does not offer cannot reshape it.
      await choose(runtime(), {
        'shell.layout': 'navbar',
        'shell.sidebar': 'classic',
        'shell.sidebarSide': 'left',
        'shell.sidebarCollapse': 'hidden',
        'shell.navbar': 'centered',
      });
      check(c);
      await choose(runtime(), { 'shell.layout': 'sidebar', 'shell.navbar': 'inline' });
      check(c);
      assert.equal(count(c, '[data-brand]'), 1);
    } finally {
      await view.unmount();
    }
  }
});

test('in a frame of its own, parts without look props follow the app’s frame, not stored settings', async () => {
  // Settings → Layout offers no frame settings while a frame replaces Shell's, so a value a
  // person stored earlier (here the navigation bar) must not reach a part they cannot change.
  function Plain({ children }) {
    return h(
      'section',
      { 'data-frame': 'plain' },
      h(AppShell.Sidebar, { header: h(AppShell.Brand) }),
      h(AppShell.Content, { topBar: h(AppShell.TopBar) }, children),
    );
  }
  const { tree } = setup({
    options: { frame: { sidebar: 'floating', sidebarCollapse: 'icons' } },
    stored: {
      'shell.layout': 'navbar',
      'shell.sidebar': 'classic',
      'shell.sidebarSide': 'right',
      'shell.sidebarCollapse': 'hidden',
    },
    app: [{ slot: 'layout.app', component: Plain, key: 'default' }],
  });
  const view = await mount(tree(h(AppShell, handed, h('p', { 'data-page': '' }))));
  try {
    await settle();
    const c = view.container;
    const sidebar = c.querySelector('[data-slot="sidebar"]');
    assert.deepEqual([sidebar.dataset.variant, sidebar.dataset.side], ['floating', 'left']);
    assert.ok(c.querySelector('main header [data-slot="sidebar-trigger"]'), 'the sidebar’s bar');
    assert.equal(count(c, 'nav[aria-label="Main navigation"]'), 1, 'the navigation once');
  } finally {
    await view.unmount();
  }
});

test('a sidebar collapsed to icons works in a frame with a bare SidebarProvider', async () => {
  // Every entry gets a tooltip then; the sidebar brings the tooltip provider itself.
  const { tree } = setup({ stored: { 'shell.sidebarCollapse': 'icons' } });
  const view = await mount(
    tree(
      h(
        SidebarProvider,
        null,
        h(AppShell.Sidebar),
        h(AppShell.Content, null, h('p', { 'data-page': '' })),
      ),
    ),
  );
  try {
    await settle();
    const navigation = view.container.querySelector('nav[aria-label="Main navigation"]');
    assert.deepEqual(titles(navigation), ['Home', 'Inbox3']);
    assert.equal(count(view.container, 'main [data-page]'), 1);
  } finally {
    await view.unmount();
  }
});

test('a frame built from scratch gets the navigation of the app’s slot and the toolbar as parts', async () => {
  // The app moved its navigation to a slot of its own; a frame never names one.
  const own = definePlugin({
    id: 'own',
    slots: { menu: defineSlot({ accepts: 'actions' }) },
    actions: {
      reports: defineAction({ title: 'Reports', href: '/reports', slots: ['own.menu'] }),
      print: defineAction({ title: 'Print', slots: ['own.menu'], execute() {} }),
    },
    ui: { pages: [{ path: '/reports', component: () => null }] },
  });
  function Entries() {
    const navigation = useShellNavigation();
    return h(
      'ul',
      { 'data-entries': '' },
      navigation.items.map((item) =>
        h(
          'li',
          { key: item.key, 'data-active': String(navigation.isActive(item.href)) },
          item.href === undefined ? 'button' : 'link',
          ':',
          item.title,
        ),
      ),
    );
  }
  function Scratch({ children }) {
    return h(
      'section',
      { 'data-frame': 'scratch' },
      h('header', null, h(AppShell.Brand), h(AppShell.Toolbar), h(AppShell.Account)),
      h(Entries),
      h(AppShell.Surface, null, children),
    );
  }
  const { tree } = setup({
    options: { navigationSlot: 'own.menu' },
    plugins: [own],
    app: [{ slot: 'layout.app', component: Scratch, key: 'default' }],
  });
  const view = await mount(tree(h(AppShell, handed, h('p', { 'data-page': '' })), '/reports'));
  try {
    await settle();
    const c = view.container;
    assert.deepEqual(
      [...c.querySelectorAll('[data-entries] li')].map((li) => [li.textContent, li.dataset.active]),
      [
        ['link:Reports', 'true'],
        ['button:Print', 'false'],
      ],
    );
    const toolbar = c.querySelector('[data-frame="scratch"] header [role="group"]');
    assert.equal(toolbar.getAttribute('aria-label'), 'App actions');
    assert.deepEqual(
      [...toolbar.querySelectorAll('button')].map((button) => button.textContent),
      ['Tool'],
    );
    assert.equal(count(c, '[data-frame="scratch"] [data-shell-surface] [data-page]'), 1);
  } finally {
    await view.unmount();
  }
});

test('a frame of its own learns which of brand, account and header the app handed in', async () => {
  let seen;
  function Menu({ children }) {
    seen = useShellParts();
    // A menu that exists only when it has something to hold.
    return h(
      'section',
      null,
      seen.brand || seen.account ? h('nav', { 'data-menu': '' }, h(AppShell.Brand)) : null,
      h(AppShell.Surface, null, children),
    );
  }
  const { tree } = setup({ app: [{ slot: 'layout.app', component: Menu, key: 'default' }] });
  const page = h('p', { 'data-page': '' });
  const view = await mount(tree(h(AppShell, { brand: handed.brand }, page)));
  try {
    await settle();
    assert.deepEqual(seen, { brand: true, account: false, header: false });
    assert.equal(count(view.container, '[data-menu] [data-brand]'), 1);
    // Nothing handed in, also not `false` or an empty text: no part, and the menu is gone.
    await view.render(tree(h(AppShell, { brand: false, account: '', header: null }, page)));
    await settle();
    assert.deepEqual(seen, { brand: false, account: false, header: false });
    assert.equal(count(view.container, '[data-menu]'), 0);
    assert.equal(count(view.container, '[data-page]'), 1);
  } finally {
    await view.unmount();
  }
});

test('the sign-in frame is centered, or split with a panel when the app says so', async () => {
  const signIn = definePlugin({
    id: 'sign-in',
    ui: {
      pages: [{ path: '/login', component: () => null, layout: 'auth' }],
      slots: [{ slot: 'shell.auth.aside', component: place('aside') }],
    },
  });
  const page = h('form', { 'data-page': '' });
  const mounted = async (options, content = h(AppShell, handed, page)) => {
    const { tree } = setup({ options, plugins: [signIn] });
    const view = await mount(tree(content, '/login'));
    await settle();
    return view;
  };
  // Centered: one column, the brand slot above the page, no panel.
  let view = await mounted();
  try {
    const frame = view.container.querySelector('[data-shell-layout="auth"]');
    assert.equal(frame.hasAttribute('data-shell-auth'), false);
    assert.equal(count(frame, '[data-place="shell.brand"]'), 1);
    assert.ok(frame.querySelector('[data-page]'));
    assert.equal(count(frame, 'aside'), 0);
    assert.equal(count(frame, '[data-place="aside"]'), 0, 'the panel exists only when split');
    assert.equal(count(view.container, 'nav'), 0, 'no navigation around sign-in');
  } finally {
    await view.unmount();
  }
  // Split: the brand and the page in one half, the app's panel in the other.
  for (const form of ['start', 'end']) {
    view = await mounted({ auth: { layout: 'split', form } });
    try {
      const frame = view.container.querySelector('[data-shell-layout="auth"]');
      assert.equal(frame.dataset.shellAuth, 'split');
      const [half, aside] = frame.children;
      assert.equal(aside.tagName, 'ASIDE');
      assert.equal(count(half, '[data-place="shell.brand"]'), 1, 'the brand stays with the page');
      assert.equal(count(half, '[data-page]'), 1);
      assert.equal(count(aside, '[data-place="aside"]'), 1);
      // The page is first in the document on both sides; `end` only reorders it on wide screens.
      assert.equal(half.className.includes('lg:order-last'), form === 'end', form);
      assert.match(aside.className, /\bhidden\b.*\blg:flex\b/, 'phones show the page alone');
    } finally {
      await view.unmount();
    }
  }
  // A frame names the shape itself; the option is only the default.
  view = await mounted(
    { auth: { layout: 'split' } },
    h(AppShell.AuthLayout, { layout: 'centered' }, page),
  );
  try {
    const frame = view.container.querySelector('[data-shell-layout="auth"]');
    assert.equal(frame.hasAttribute('data-shell-auth'), false);
  } finally {
    await view.unmount();
  }
  view = await mounted(undefined, h(AppShell.AuthLayout, { layout: 'split', form: 'end' }, page));
  try {
    const frame = view.container.querySelector('[data-shell-layout="auth"]');
    assert.equal(frame.dataset.shellAuth, 'split');
    assert.ok(frame.firstElementChild.className.includes('lg:order-last'));
  } finally {
    await view.unmount();
  }
  // A look's own content takes the panel, before the slot.
  view = await mounted(
    undefined,
    h(AppShell.AuthLayout, { layout: 'split', aside: h('div', { 'data-look': '' }) }, page),
  );
  try {
    const aside = view.container.querySelector('aside');
    assert.equal(count(aside, '[data-look]'), 1);
    assert.equal(count(aside, '[data-place="aside"]'), 0);
  } finally {
    await view.unmount();
  }
});

test('the split sign-in frame shows the picture of the page, and the page flat', async () => {
  const pages = definePlugin({
    id: 'sign-in',
    ui: {
      pages: [
        { path: '/auth/sign-in', component: () => null, layout: 'auth' },
        { path: '/auth/sign-up', component: () => null, layout: 'auth' },
      ],
    },
  });
  const page = h('form', { 'data-page': '' });
  const auth = {
    layout: 'split',
    picture: '/pictures/default.jpg',
    pictures: {
      'sign-up': { src: '/pictures/join.jpg', alt: 'A team', title: 'Join', text: 'Free' },
    },
  };
  const mounted = async (path, plugins = [pages], options = { auth }) => {
    const { tree } = setup({ options, plugins });
    const view = await mount(tree(h(AppShell, handed, page), path));
    await settle();
    return view;
  };
  let view = await mounted('/auth/sign-in');
  try {
    const frame = view.container.querySelector('[data-shell-layout="auth"]');
    const image = frame.querySelector('aside img');
    assert.equal(image.getAttribute('src'), '/pictures/default.jpg', 'pages without their own');
    assert.equal(image.getAttribute('alt'), '', 'a picture that decorates');
    assert.equal(frame.querySelector('aside p'), null, 'no title, no text');
    const surface = frame.querySelector('[data-auth-surface="flat"]');
    assert.ok(surface?.querySelector('[data-page]'), 'the page shows flat in the split frame');
  } finally {
    await view.unmount();
  }
  view = await mounted('/auth/sign-up');
  try {
    const aside = view.container.querySelector('aside');
    assert.equal(aside.querySelector('img').getAttribute('src'), '/pictures/join.jpg');
    assert.equal(aside.querySelector('img').getAttribute('alt'), 'A team');
    assert.deepEqual(
      [...aside.querySelectorAll('[data-shell-glass] p')].map((text) => text.textContent),
      ['Join', 'Free'],
      'the title and text sit on frosted glass',
    );
  } finally {
    await view.unmount();
  }
  // What the app puts into the aside slot wins over the picture.
  const aside = definePlugin({
    id: 'quote',
    ui: { slots: [{ slot: 'shell.auth.aside', component: place('aside') }] },
  });
  view = await mounted('/auth/sign-in', [pages, aside]);
  try {
    const panel = view.container.querySelector('aside');
    assert.equal(count(panel, '[data-place="aside"]'), 1);
    assert.equal(count(panel, 'img'), 0);
  } finally {
    await view.unmount();
  }
  // The centered frame keeps the page's own surface.
  view = await mounted('/auth/sign-in', [pages], { auth: { ...auth, layout: 'centered' } });
  try {
    assert.equal(count(view.container, '[data-auth-surface]'), 0);
    assert.equal(count(view.container, 'img'), 0);
  } finally {
    await view.unmount();
  }
});

test('the picture options are checked when the app starts', () => {
  assert.throws(
    () => parseShellOptions({ auth: { pictures: { 'Sign In': '/a.jpg' } } }),
    /auth\.pictures/,
  );
  assert.throws(() => parseShellOptions({ auth: { picture: { alt: 'x' } } }), /auth\.picture/);
  assert.deepEqual(parseShellOptions({ auth: { picture: '/a.jpg' } }).auth, { picture: '/a.jpg' });
});
