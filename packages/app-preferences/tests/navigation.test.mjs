import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRuntime,
  createTranslationPlugin,
  definePlugin,
  defineSettings,
  isBitaKitStartupError,
  setting,
} from '@bitakit/core';
import appPreferencesPlugin from '../dist/foundation.js';

const Icon = () => null;
const todos = definePlugin({
  id: 'todos',
  metadata: { title: 'Todos', name: '@acme/todos', description: 'Task lists.', icon: Icon },
  settings: defineSettings(
    { pageSize: setting({ default: 20 }) },
    { title: 'Tasks', category: 'content', order: 5, icon: Icon, shortcut: 'Alt+Shift+T' },
  ),
});
const hiddenOnly = definePlugin({
  id: 'quiet',
  settings: defineSettings({ secret: setting({ default: 'x', hidden: true }) }),
});
const app = {
  settings: defineSettings({ compact: setting({ default: false }) }),
};
const ids = (runtime, prefix) =>
  Object.keys(runtime.actions.getState().actions)
    .filter((id) => id.startsWith(prefix))
    .sort();

test('setup projects sections, the settings entry and plugin results as URL Actions', () => {
  const runtime = createRuntime({
    ...app,
    plugins: [appPreferencesPlugin(), todos, hiddenOnly],
  });
  const stop = runtime.mount();
  try {
    const action = (id) => runtime.actions.resolve(id);
    assert.deepEqual(ids(runtime, 'settings.section.'), [
      'settings.section.app',
      'settings.section.app-preferences',
      'settings.section.todos',
    ]);
    const tasks = action('settings.section.todos');
    assert.equal(tasks.title, 'Tasks');
    assert.equal(tasks.href, '/settings/todos');
    assert.equal(tasks.icon, Icon);
    assert.equal(tasks.order, 5);
    assert.deepEqual(tasks.shortcut, { keys: 'Alt+Shift+T' }, 'the section shortcut opens it');
    assert.deepEqual(
      tasks.groups.map((group) => [group.id, group.title]),
      [
        ['settings.category.content', 'Content'],
        ['settings.pages', undefined],
      ],
      'the category heads the action; the pages group collects every section',
    );
    assert.deepEqual(runtime.destinationOf(tasks), { kind: 'settings', plugin: 'todos' });
    const general = action('settings.section.app');
    assert.equal(general.href, '/settings/general');
    assert.equal(general.groups[0].title, 'General');
    assert.deepEqual(runtime.destinationOf(general), { kind: 'settings' });
    assert.equal(general.shortcut, undefined);
    assert.equal(action('settings.section.app-preferences').href, '/settings/plugins');

    const entry = action('app-preferences.settings');
    assert.equal(entry.title, 'Settings');
    assert.equal(entry.href, '/settings');
    assert.deepEqual(
      entry.groups.map((group) => group.id),
      ['navigation'],
    );

    assert.deepEqual(ids(runtime, 'settings.plugins.'), [
      'settings.plugins.app-preferences',
      'settings.plugins.quiet',
      'settings.plugins.todos',
    ]);
    const plugin = action('settings.plugins.todos');
    assert.equal(plugin.title, 'Todos');
    assert.equal(plugin.description, 'Task lists.');
    assert.equal(plugin.href, '/settings/plugins?plugin=todos');
    assert.deepEqual(
      plugin.groups.map((group) => [group.id, group.title]),
      [
        ['settings.plugins.heading', 'Plugins'],
        ['settings.plugins', undefined],
      ],
    );
    assert.deepEqual(runtime.destinationOf(plugin), { kind: 'plugin', plugin: 'todos' });
    assert.ok(action('settings.plugins.quiet').icon, 'plugins without an icon get the default');
  } finally {
    stop();
  }
  assert.deepEqual(
    [...ids(runtime, 'settings.'), ...ids(runtime, 'app-preferences.')],
    [],
    'stopping removes every projected Action',
  );
});

test('the base path and entry groups are options; titles follow translation changes', () => {
  let messages = {
    'app-preferences.ui.settings': 'Einstellungen',
    'app-preferences.ui.plugins': 'Erweiterungen',
    'settings.categories.content.title': 'Inhalte',
    'todos.settings.title': 'Aufgaben',
    'plugins.todos.name': 'Aufgabenlisten',
  };
  const translator = () =>
    Object.assign((key) => messages[key] ?? key, { has: (key) => Object.hasOwn(messages, key) });
  const translation = createTranslationPlugin(translator());
  const runtime = createRuntime({
    ...app,
    plugins: [
      translation,
      appPreferencesPlugin({ basePath: '/preferences/', groups: ['account', 'navigation'] }),
      todos,
    ],
  });
  const stop = runtime.mount();
  try {
    const action = (id) => runtime.actions.resolve(id);
    assert.equal(action('settings.section.todos').href, '/preferences/todos');
    assert.equal(action('settings.section.todos').title, 'Aufgaben');
    assert.equal(action('settings.section.todos').groups[0].title, 'Inhalte');
    assert.equal(action('settings.plugins.todos').href, '/preferences/plugins?plugin=todos');
    assert.equal(action('settings.plugins.todos').title, 'Aufgabenlisten');
    assert.equal(action('settings.plugins.todos').groups[0].title, 'Erweiterungen');
    const entry = action('app-preferences.settings');
    assert.equal(entry.title, 'Einstellungen');
    assert.equal(entry.href, '/preferences');
    assert.deepEqual(entry.groups.map((group) => group.id).sort(), ['account', 'navigation']);

    messages = {
      'settings.categories.content.title': 'Content pages',
      'todos.settings.title': 'Task settings',
    };
    translation.update(translator());
    assert.equal(action('settings.section.todos').title, 'Task settings');
    assert.equal(
      action('settings.section.todos')
        .groups.map((group) => group.title)
        .join(),
      'Content pages,',
      'a new category title keeps the pages group',
    );
    assert.equal(action('settings.plugins.todos').title, 'Todos');
    assert.equal(action('app-preferences.settings').title, 'Settings');
  } finally {
    stop();
  }
  translation.update(translator());
  assert.equal(runtime.actions.resolve('settings.section.todos'), undefined);
});

test('an invalid base path is a startup error of App Preferences', () => {
  const runtime = createRuntime({ plugins: [appPreferencesPlugin({ basePath: 'settings' })] });
  assert.throws(
    () => runtime.mount(),
    (error) =>
      isBitaKitStartupError(error) &&
      error.plugin === 'app-preferences' &&
      /must start with "\/"/.test(error.message),
  );
});

test('Settings entry uses explicit slot targets independently of logical groups', async () => {
  const { defineSlot } = await import('@bitakit/core');
  for (const targets of [undefined, [], ['custom.nav']]) {
    const runtime = createRuntime({
      slots: {
        'shell.navigation': defineSlot({ accepts: 'actions' }),
        'custom.nav': defineSlot({ accepts: 'actions' }),
      },
      plugins: [appPreferencesPlugin({ groups: [], slots: targets })],
    });
    const stop = runtime.mount();
    try {
      await runtime.ready;
      assert.equal(
        runtime.slots.get('shell.navigation').items.length,
        targets === undefined ? 1 : 0,
      );
      assert.equal(runtime.slots.get('custom.nav').items.length, targets?.length ? 1 : 0);
      assert.ok(runtime.actions.get('app-preferences.settings'));
    } finally {
      await stop();
    }
    assert.equal(runtime.slots.get('custom.nav').items.length, 0);
  }
});

test('a section visible rule follows its stores, hides on a throw and covers additional pages', async () => {
  const { defineService } = await import('@bitakit/core');
  let gate;
  let seen;
  const admin = definePlugin({
    id: 'admin',
    services: {
      gate: defineService(({ store }) => {
        gate = store({ open: false, fail: false });
        return { state: gate };
      }),
    },
    settings: defineSettings(
      { paused: setting({ default: false }) },
      {
        title: 'Marketplace',
        visible: (context) => {
          seen = context;
          const { open, fail } = context.services.admin.gate.state.get();
          if (fail) throw new Error('not yet');
          return open;
        },
      },
    ),
    ui: { settings: { pages: [{ id: 'rules', title: 'Rules', component: () => null }] } },
  });
  const quiet = definePlugin({
    id: 'quiet',
    settings: defineSettings({ hush: setting({ default: true }) }, { visible: false }),
  });
  const runtime = createRuntime({ plugins: [appPreferencesPlugin(), admin, quiet, todos] });
  const stop = runtime.mount();
  try {
    await runtime.ready;
    const visible = (id) => runtime.actions.getState().actions[`settings.section.${id}`]?.visible;
    assert.equal(visible('admin'), false, 'closed until the rule answers true');
    assert.equal(visible('admin/rules'), false, 'an additional page follows its plugin');
    assert.equal(visible('quiet'), false, 'a static false');
    assert.equal(visible('todos'), true, 'no rule, always shown');
    assert.deepEqual(Object.keys(seen), ['services'], 'the rule reads the services');
    gate.set({ open: true, fail: false });
    assert.equal(visible('admin'), true, 'a store change runs the rule again');
    assert.equal(visible('admin/rules'), true);
    gate.set({ open: true, fail: true });
    assert.equal(visible('admin'), false, 'a rule that throws hides the section');
  } finally {
    await stop();
  }
});

test('a settings section visible rule must be a boolean or a function', () => {
  assert.throws(
    () => defineSettings({ a: setting({ default: 1 }) }, { visible: 'yes' }),
    /`visible` must be a boolean or a function/,
  );
});
