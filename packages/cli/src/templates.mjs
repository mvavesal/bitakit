/**
 * File templates for plugins and their contributions. Each function returns a map of
 * module-relative paths to file contents; callers decide where the module root is
 * (`src/plugins/<name>` in an app, `src` in a standalone plugin package).
 */

/** Plugin and contribution names: lowercase, starting with a letter, words joined by hyphens. */
export const namePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function validateName(name, what = 'name') {
  if (!namePattern.test(name ?? ''))
    throw new Error(
      `Invalid ${what} "${name ?? ''}". Use lowercase letters and digits, optionally joined by hyphens (for example "notes" or "user-notes").`,
    );
  return name;
}

const words = (name) => name.split('-');
/** `user-notes` → `User notes` */
export const titleOf = (name) => {
  const text = words(name).join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
/** `user-notes` → `UserNotes` */
export const pascalOf = (name) =>
  words(name)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
/** Property access for a plugin namespace: `.notes` or `['user-notes']`. */
const member = (name) =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? `.${name}` : `[${JSON.stringify(name)}]`;

/**
 * The smallest working feature: one page, plus its navigation link when the app has a navigation
 * slot. More files are added one at a time with `bitakit add <kind>`.
 */
export function starterFiles(name, { navigationSlot } = {}) {
  validateName(name, 'plugin name');
  const title = titleOf(name);
  const component = `${pascalOf(name)}Page`;
  return {
    ...(navigationSlot
      ? {
          'actions/open.ts': `import { defineAction } from '@bitakit/core';

// The menu entry for this feature; the page lives in ui/pages/index.tsx.
export default defineAction({ title: '${title}', href: '/${name}', groups: ['navigation'], slots: [${JSON.stringify(navigationSlot)}] });
`,
        }
      : {}),
    'ui/pages/index.tsx': `'use client';
import { PageHeader } from '@bitakit/ui/components';

// Served at /${name}; the file's place under ui/pages is the URL.
// Grow the feature one file at a time:
//   shared state -> npx bitakit add service ${name}/<name> (starts as a counter store)
//   a button     -> npx bitakit add action ${name}/archive (bind it with <Action id="${name}.archive">)
export default function ${component}() {
  return <PageHeader title="${title}" subtitle="Edit this page in src/plugins/${name}/ui/pages/index.tsx." />;
}
`,
  };
}

/**
 * A complete feature: a service that owns the data, typed events, actions that change it, a
 * navigation link and a page. `minimal` keeps only the service, the events and one action.
 */
export function pluginFiles(name, { minimal = false, navigationSlot } = {}) {
  validateName(name, 'plugin name');
  const title = titleOf(name);
  const list = `services${member(name)}.list`;
  const files = {
    'services/list.ts': `import { defineService } from '@bitakit/core';

export type Entry = { id: number; title: string };

/**
 * The ${title} plugin's data and behavior. Entries live in memory, so a page reload starts
 * empty. Replace the body with calls to your API or database when you are ready.
 */
export default defineService(({ store, events }) => {
  // Observable state: actions and pages follow it without any wiring.
  // Resources belong in onStart/onStop; Core awaits cleanup before replacement.
  const state = store<{ entries: Entry[] }>({ entries: [] });
  return {
    state,
    add(title: string) {
      state.set((s) => ({ entries: [...s.entries, { id: Date.now(), title: title.trim() }] }));
      events.emit('${name}.changed', { kind: 'added' });
    },
    remove(id: number) {
      state.set((s) => ({ entries: s.entries.filter((entry) => entry.id !== id) }));
      events.emit('${name}.changed', { kind: 'removed' });
    },
  };
});
`,
    'events.ts': `import { defineEvents, event } from '@bitakit/core';

// Other plugins listen with events.on('${name}.changed', ...). Only this plugin emits it.
export default defineEvents({
  changed: event<{ kind: 'added' | 'removed' }>(),
});
`,
    'actions/add.ts': `import { defineAction } from '@bitakit/core';

export default defineAction<string>({
  title: 'Add entry',
  // Buttons bound to this action are disabled while their input is empty.
  enabled: ({ input }) => typeof input === 'string' && input.trim().length > 0,
  // Runs when a bound button or your code executes "${name}.add".
  execute: ({ services, input }) => ${list}.add(input),
});
`,
  };
  if (minimal) return files;
  return {
    ...files,
    'actions/remove.ts': `import { defineAction } from '@bitakit/core';

export default defineAction<number>({
  title: 'Remove',
  // Each row tracks its own pending state.
  concurrency: 'per-input',
  execute: ({ services, input }) => ${list}.remove(input),
});
`,
    'actions/clear.ts': `import { defineAction } from '@bitakit/core';

export default defineAction({
  title: 'Clear all',
  // Re-evaluated whenever the list's store changes.
  enabled: ({ services }) => ${list}.state.get().entries.length > 0,
  confirm: 'Remove all entries?',
  execute: ({ services }) => {
    for (const entry of ${list}.state.get().entries) ${list}.remove(entry.id);
  },
  success: 'All entries removed',
});
`,
    'actions/open.ts': `import { defineAction } from '@bitakit/core';

// The page lives in ui/pages/index.tsx. Placement is explicit; groups are logical queries.
export default defineAction({ title: '${title}', href: '/${name}', groups: ['navigation']${navigationSlot ? `, slots: [${JSON.stringify(navigationSlot)}]` : ''} });
`,
    'ui/pages/index.tsx': pageFile(name, `/${name}`, title, { list: true }),
  };
}

/**
 * The Todo sample (`create-app --sample`), written relative to the plugins folder. It teaches
 * by level: `todos` starts with a page, Actions and a service, adds a setting, then announces
 * changes (`events.ts`) and offers an extension point (`slots/footer.ts`). `activity` is a
 * second plugin that listens to those events and fills that slot without changing `todos`.
 */
export function sampleFiles({ navigationSlot } = {}) {
  return {
    'todos/services/list.ts': `import { defineService } from '@bitakit/core';

export type Todo = { id: number; title: string };

// The todo list. It lives in memory, so a reload starts empty; call your API here later.
export default defineService(({ store, events }) => {
  const state = store<{ todos: Todo[] }>({ todos: [] });
  let next = 1;
  return {
    state,
    add(title: string) {
      const todo = { id: next++, title: title.trim() };
      state.set((current) => ({ todos: [...current.todos, todo] }));
      events.emit('todos.changed', { kind: 'added', title: todo.title });
    },
    remove(id: number) {
      const removed = state.get().todos.find((todo) => todo.id === id);
      state.set((current) => ({ todos: current.todos.filter((todo) => todo.id !== id) }));
      if (removed) events.emit('todos.changed', { kind: 'removed', title: removed.title });
    },
    clear() {
      state.set({ todos: [] });
      events.emit('todos.changed', { kind: 'cleared' });
    },
  };
});
`,
    'todos/actions/add.ts': `import { defineAction } from '@bitakit/core';

export default defineAction<string>({
  title: 'Add',
  // Bound buttons stay disabled while the input is empty or the list is full.
  enabled: ({ input, services, settings }) =>
    !!input?.trim() && services.todos.list.state.get().todos.length < settings.todos.limit.get(),
  execute: ({ services, input }) => services.todos.list.add(input),
});
`,
    'todos/actions/remove.ts': `import { defineAction } from '@bitakit/core';

export default defineAction<number>({
  title: 'Remove',
  // Each row tracks its own pending state.
  concurrency: 'per-input',
  execute: ({ services, input }) => services.todos.list.remove(input),
});
`,
    'todos/actions/clear.ts': `import { defineAction } from '@bitakit/core';

export default defineAction({
  title: 'Clear all',
  enabled: ({ services }) => services.todos.list.state.get().todos.length > 0,
  confirm: 'Delete every todo?',
  execute: ({ services }) => services.todos.list.clear(),
  success: 'All todos deleted',
});
`,
    'todos/actions/open.ts': `import { defineAction } from '@bitakit/core';

// The menu entry for the page in ui/pages/index.tsx.
export default defineAction({ title: 'Todos', href: '/todos', groups: ['navigation']${navigationSlot ? `, slots: [${JSON.stringify(navigationSlot)}]` : ''} });
`,
    'todos/settings.ts': `import { defineSettings, setting } from '@bitakit/core';

// A user setting with a default. Actions read it as settings.todos.limit.get().
export default defineSettings({
  limit: setting({ default: 20, control: 'number', label: 'Maximum todos' }),
});
`,
    'todos/events.ts': `import { defineEvents, event } from '@bitakit/core';

// Tells other plugins what changed; they listen with events.on('todos.changed', ...).
export default defineEvents({
  changed: event<{ kind: 'added' | 'removed' | 'cleared'; title?: string }>(),
});
`,
    'todos/slots/footer.ts': `import { defineSlot } from '@bitakit/core';

// An extension point below the list, todos.footer. Other plugins fill it from ui/slots/todos.footer.tsx.
export default defineSlot({ accepts: 'component' });
`,
    'todos/ui/pages/index.tsx': `'use client';
import { useState } from 'react';
import { Action, PluginSlot, useServiceState } from '@bitakit/ui';
import { Button, Input, PageHeader } from '@bitakit/ui/components';

// Served at /todos. Each button takes its label, disabled and pending state from its Action.
export default function TodosPage() {
  const todos = useServiceState('todos.list', (state) => state.todos, []);
  const [title, setTitle] = useState('');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Todos" subtitle="Add a todo and press Enter. Everything here lives in src/plugins/todos." />
      {/* Enter submits the form, which clicks the bound Add button. */}
      <form className="flex gap-2" onSubmit={(event) => event.preventDefault()}>
        <Input
          value={title}
          placeholder="What needs doing?"
          aria-label="New todo"
          onChange={(event) => setTitle(event.target.value)}
        />
        <Action id="todos.add" input={title} onExecuted={() => setTitle('')}>
          <Button type="submit" />
        </Action>
      </form>
      <ul className="flex flex-col gap-2">
        {todos.map((todo) => (
          <li key={todo.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{todo.title}</span>
            <Action id="todos.remove" input={todo.id}>
              <Button variant="ghost" size="sm" />
            </Action>
          </li>
        ))}
      </ul>
      <Action id="todos.clear">
        <Button variant="outline" className="self-start" />
      </Action>
      <PluginSlot name="todos.footer" />
    </div>
  );
}
`,
    'activity/services/feed.ts': `import { defineService } from '@bitakit/core';

// Listens to the todos plugin without changing it; the listener ends when this plugin stops.
export default defineService(({ store, events }) => {
  const state = store<{ entries: string[] }>({ entries: [] });
  events.on('todos.changed', ({ data }) => {
    const entry =
      data.kind === 'cleared' ? 'Cleared the list' : \`\${data.kind === 'added' ? 'Added' : 'Removed'} "\${data.title}"\`;
    state.set((current) => ({ entries: [entry, ...current.entries].slice(0, 5) }));
  });
  return { state };
});
`,
    'activity/ui/slots/todos.footer.tsx': `'use client';
import { useServiceState } from '@bitakit/ui';

// Fills the todos.footer slot that the todos plugin declares; todos itself is unchanged.
export default function RecentActivity() {
  const entries = useServiceState('activity.feed', (state) => state.entries, []);
  if (!entries.length) return null;
  return (
    <section aria-label="Recent activity" className="flex flex-col gap-2">
      <p>Recent activity</p>
      <ul className="flex flex-col gap-1">
        {entries.map((entry, index) => (
          <li key={index}>{entry}</li>
        ))}
      </ul>
    </section>
  );
}
`,
  };
}

export function pageFile(plugin, path, title, { list = false } = {}) {
  const component = `${pascalOf(path.split('/').filter(Boolean).join('-') || plugin)}Page`;
  if (!list)
    return `'use client';
import { PageHeader } from '@bitakit/ui/components';

// Served at ${path}; the path comes from this file's location under ui/pages.
export default function ${component}() {
  return <PageHeader title="${title}" subtitle="Edit this page in the ${plugin} plugin." />;
}
`;
  return `'use client';
import { useState } from 'react';
import { Action, useServiceState } from '@bitakit/ui';
import { Button, Input, PageHeader } from '@bitakit/ui/components';

// Served at ${path}; the path comes from this file's location under ui/pages.
export default function ${component}() {
  // Re-renders whenever the service's store changes.
  const entries = useServiceState('${plugin}.list', (state) => state.entries, []);
  const [title, setTitle] = useState('');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="${title}" subtitle="Add and remove entries. Everything here lives in the ${plugin} plugin." />
      <div className="flex gap-2">
        <Input
          value={title}
          placeholder="New entry"
          aria-label="New entry"
          onChange={(event) => setTitle(event.target.value)}
        />
        <Action id="${plugin}.add" input={title} onExecuted={() => setTitle('')}>
          <Button />
        </Action>
      </div>
      <ul className="flex flex-col gap-2">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{entry.title}</span>
            <Action id="${plugin}.remove" input={entry.id}>
              <Button variant="ghost" size="sm" />
            </Action>
          </li>
        ))}
      </ul>
      <Action id="${plugin}.clear">
        <Button variant="outline" className="self-start" />
      </Action>
    </div>
  );
}
`;
}

/** `plugin` names the owning plugin in the hint when the caller knows it. */
export function actionFile(name, plugin) {
  const segments = name.split('/');
  segments.forEach((segment) => validateName(segment, 'action name'));
  const services = plugin ? `services${member(plugin)}` : 'services.<plugin>';
  return `import { defineAction } from '@bitakit/core';

export default defineAction({
  title: '${titleOf(segments.at(-1))}',
  // Services are services.<plugin>.<name>; reading an unknown one fails with a named error.
  execute: ({ services }) => {
    // Call your services here, for example ${services}.<name>.<method>().
  },
});
`;
}

/** Retains the generated fields and store; navigation and body placement are automatic. */
export function settingsPageFile() {
  return `'use client';
import type { ReactNode } from 'react';
import type { SettingsCatalogSection, SettingsCatalogField } from '@bitakit/app-preferences';

// Requires @bitakit/app-preferences. Add custom content alongside the canonical fields.
// No Action, navigation entry or slot registration is needed for this page.
export default function SettingsPage({ section, renderField }: {
  section: SettingsCatalogSection;
  renderField: (field: SettingsCatalogField) => ReactNode;
}) {
  return <>{section.fields.map(renderField)}</>;
}
`;
}

export function serviceFile(name, plugin = '<plugin>') {
  const segments = name.split('/');
  segments.forEach((segment) => validateName(segment, 'service name'));
  const id = `${plugin}.${segments.join('.')}`;
  return `import { defineService } from '@bitakit/core';

/**
 * Shared state and logic: services.${id} in services and Actions,
 * useServiceState('${id}', (state) => state.count, 0) in React.
 * Async work goes in onStart, cleanup in onStop.
 */
export default defineService(({ store }) => {
  const state = store({ count: 0 });
  return {
    state,
    increment: () => state.set((s) => ({ count: s.count + 1 })),
  };
});
`;
}

export function eventsFile(plugin) {
  return `import { defineEvents, event } from '@bitakit/core';

// Names are prefixed with the plugin ID: emit and listen as '${plugin}.<name>'.
export default defineEvents({
  changed: event<{ id: number }>(),
});
`;
}

export function settingsFile(plugin) {
  return `import { defineSettings, setting } from '@bitakit/core';

// Saved preferences of this feature. Read them as settings.${plugin}.<name>.get() in services and
// Actions, or useSetting('${plugin}.<name>').value in React. Each gets a field on /settings/${plugin}.
export default defineSettings({
  pageSize: setting({ default: 20, control: 'number', label: 'Items per page' }),
});
`;
}

/**
 * A starter agent skill (`skills/<name>/SKILL.md`) in the open Agent Skills format: the
 * frontmatter an agent loads it by (`name`, the folder's name, and `description`, which says when
 * to use it) and a short outline to replace. Longer material goes into `references/<topic>.md`
 * beside it, linked from the text.
 */
export function skillFile(name) {
  return `---
name: ${name}
description: What this skill helps with, and when an agent should use it (a task, a file, a command).
---

# ${titleOf(name)}

One paragraph: what an agent can do with this skill and what it must know before it starts.

## When to use it

- A task this skill covers, in the words a person would ask for it
- The files or commands that show the task is at hand

## Steps

1. The first thing to do, with the exact command or file
2. The check that proves it worked

## More

Put longer material into \`references/<topic>.md\` beside this file and link it here, so an agent
reads it only when it needs it.
`;
}

/** Where `@bitakit/shell` publishes the JSON Schema of theme files (its `themeFileSchemaUrl`). */
export const themeSchemaUrl = 'https://unpkg.com/@bitakit/shell/dist/theme.schema.json';

/**
 * A starter theme file (`themes/<id>.json`): `$schema`, the id and a name, and the colors people
 * see first in pairs (a surface with its text), each for light and for dark, around one hue.
 * Tokens it leaves out inherit the central theme; the format is in `@bitakit/shell`'s README.
 */
export function themeFile(id) {
  const hue = 200;
  const color = (lightness, chroma) => `oklch(${lightness} ${chroma} ${hue})`;
  const theme = {
    $schema: themeSchemaUrl,
    schemaVersion: 1,
    id,
    name: titleOf(id),
    shared: { radius: '0.875rem' },
    light: {
      background: color(0.975, 0.018),
      foreground: color(0.2, 0.02),
      card: color(0.995, 0.008),
      'card-foreground': color(0.2, 0.02),
      popover: color(0.995, 0.008),
      'popover-foreground': color(0.2, 0.02),
      primary: color(0.5, 0.12),
      'primary-foreground': color(0.99, 0.004),
      secondary: color(0.92, 0.03),
      'secondary-foreground': color(0.2, 0.02),
      muted: color(0.93, 0.02),
      'muted-foreground': color(0.45, 0.03),
      accent: color(0.89, 0.04),
      'accent-foreground': color(0.2, 0.02),
      border: color(0.85, 0.02),
      input: color(0.6, 0.02),
      ring: color(0.5, 0.12),
    },
    dark: {
      background: color(0.17, 0.02),
      foreground: color(0.97, 0.015),
      card: color(0.21, 0.015),
      'card-foreground': color(0.97, 0.015),
      popover: color(0.21, 0.015),
      'popover-foreground': color(0.97, 0.015),
      primary: color(0.78, 0.11),
      'primary-foreground': color(0.17, 0.02),
      secondary: color(0.28, 0.03),
      'secondary-foreground': color(0.97, 0.015),
      muted: color(0.27, 0.02),
      'muted-foreground': color(0.78, 0.03),
      accent: color(0.32, 0.04),
      'accent-foreground': color(0.97, 0.015),
      border: color(0.36, 0.02),
      input: color(0.62, 0.02),
      ring: color(0.78, 0.11),
    },
  };
  return `${JSON.stringify(theme, null, 2)}\n`;
}

export function layoutFile(family, variant) {
  const component = `${pascalOf(variant === undefined ? family : `${family}-${variant}`)}Layout`;
  return `import type { ReactNode } from 'react';

// A candidate for the layout.${family} slot. Pages choose the family with:
//   export const layout = '${family}';
// With several candidates, pick one in bitakit.config.ts: choose: { 'layout.${family}': '${variant ?? 'default'}' }
export default function ${component}({ children }: { children?: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>;
}
`;
}

export function slotFile(plugin, slot) {
  const component = `${pascalOf(slot.replace(/\./g, '-'))}Slot`;
  return `'use client';

// A contribution to the "${slot}" slot; its owner renders it with <PluginSlot name="${slot}" />.
// In a list slot it appears next to the others (export const order = 1 sorts them). In a single
// slot, a replaceable part such as screen.not-found, it replaces the owner's default.
export default function ${component}() {
  return <span className="text-sm text-muted-foreground">${plugin}</span>;
}

`;
}

/** An extension point this plugin owns; `slotFile` contributes a widget to one. */
export function slotDefinitionFile(id = '<plugin>.<name>') {
  return `import { defineSlot } from '@bitakit/core';

// An extension point other plugins can fill. Render it where it belongs: <PluginSlot name="${id}" />.
// Another plugin adds a widget with: npx bitakit add slot <their-plugin>/${id}
export default defineSlot({ accepts: 'component', policy: 'list' });
`;
}

export function dialogFile(plugin, name) {
  const component = `${pascalOf(name)}Dialog`;
  return `'use client';
import { Button } from '@bitakit/ui/components';

// Opened by an action with dialog: ${component}; the host decides the frame (dialog, sheet, drawer).
export default function ${component}({ close }: { input?: unknown; close: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Content of ${plugin}.${name}.</p>
      <Button type="button" onClick={close}>
        Done
      </Button>
    </div>
  );
}
`;
}

export function providerFile(plugin, name) {
  const component = `${pascalOf(name)}Provider`;
  return `'use client';
import type { ReactNode } from 'react';

// Wrapped around the app by BitaKitProvider; export const requires = ['other-plugin.provider'] to order providers.
export default function ${component}({ children }: { children: ReactNode }) {
  return children;
}
`;
}

export function interceptorFile(plugin, name) {
  return `import { defineInterceptor } from '@bitakit/core';

// Observes every action of this plugin; use action: '${plugin}.<name>' for one of them.
export default defineInterceptor({
  action: '${plugin}.*',
  before: ({ id, input }) => {
    console.debug('[${plugin}] ${name}', id, input);
  },
});
`;
}

/** `remote.todos.add` or `remote["user-notes"].archive` for an operation ID. */
const remotePath = (id) => `remote${id.split('.').map(member).join('')}`;

/**
 * The operation `<plugin>.<name>` (`bitakit add action … --server`): a server Action in
 * `server/actions/<name>.ts` that only organization members may call, exposed to the browser.
 * `button` is the plugin's file that declares the button, relative to the plugin folder, when it
 * already exists (`actions.ts`, `actions.add.ts`); by default `actions/<name>.ts`.
 */
export function serverActionFile(name, plugin, { button = `actions/${name}.ts` } = {}) {
  const segments = name.split('/');
  const id = `${plugin}.${segments.join('.')}`;
  // A record file such as actions.ts declares the button under a key: "the button add in actions.ts".
  const spelled = button
    .replace(/\.[cm]?[jt]sx?$/, '')
    .split(/[\\/.]/)
    .slice(1);
  const key = segments.slice(spelled.length);
  const where =
    spelled.join('.') === segments.join('.')
      ? `the button in ${button}`
      : `the button ${key.join('.')} in ${button}`;
  return `// The operation ${id}. It runs only on the server; ${where} calls it
// with ${remotePath(id)}(input). Tests: tests/${id}.server.test.ts.
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

export default defineAction({
  // Who may call it: 'public', 'user', 'organization' or { permission: { <resource>: ['<operation>'] } }.
  access: 'organization',
  // The browser may call it over HTTP; without expose it is callable on the server only.
  expose: true,
  input: z.object({ title: z.string().min(1) }),
  // The caller receives exactly this shape; other keys are left out.
  output: z.object({ title: z.string(), organizationId: z.string() }),
  execute: ({ input, ctx }) => {
    // Read and change data here, always scoped to ctx.organization.id.
    return { title: input.title, organizationId: ctx.organization.id };
  },
});
`;
}

/** The button for a server operation: a client Action that calls it through `remote`. */
export function remoteActionFile(name, plugin) {
  const segments = name.split('/');
  const id = `${plugin}.${segments.join('.')}`;
  return `import { defineAction } from '@bitakit/core';

// The button. The operation runs on the server (server/actions/${name}.ts); remote calls it over HTTP.
export default defineAction<{ title: string }>({
  title: '${titleOf(segments.at(-1))}',
  execute: ({ input, remote }) => ${remotePath(id)}(input),
});
`;
}

/** A server service (`bitakit add service … --server`): logic shared by the plugin's operations. */
export function serverServiceFile(name, plugin) {
  const id = `${plugin}.${name.split('/').join('.')}`;
  return `import { defineService } from '@bitakit/core/server';

/**
 * Server logic for this plugin's operations: services.${id} in server Actions, interceptors and
 * other server services. One instance serves every request, so keep data per organization or
 * user (ctx.organization.id), never in one shared field.
 */
export default defineService(() => {
  const counts = new Map<string, number>();
  return {
    increment(organizationId: string) {
      const next = (counts.get(organizationId) ?? 0) + 1;
      counts.set(organizationId, next);
      return next;
    },
  };
});
`;
}

/** A server interceptor (`bitakit add interceptor … --server`): runs around the plugin's operations. */
export function serverInterceptorFile(plugin, name) {
  return `import { defineInterceptor } from '@bitakit/core/server';

// Runs around this plugin's server operations after the access and input checks, with the
// caller's ctx. Returning false refuses the call; after and onError only observe.
export default defineInterceptor({
  action: '${plugin}.*',
  before: ({ id, ctx }) => {
    console.debug('[${plugin}] ${name}', id, ctx.user?.id ?? 'anonymous');
  },
});
`;
}

/**
 * The test of one server operation (`bitakit add action … --server`), run from the app root with
 * `node --test`: a member of the organization, a member of another one and a signed-out caller.
 * `directory` is the plugin folder relative to that root; `id` is only needed when the folder is
 * not under a `plugins` directory.
 */
export function serverTestFile(name, plugin, { directory, id }) {
  const operation = `${plugin}.${name.split('/').join('.')}`;
  const call = (caller) => `${caller}${operation.split('.').map(member).join('')}`;
  return `import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { identity, mountServer } from '@bitakit/core/testing';

// The server half of ${plugin}, booted once; as() calls it as different people.
const server = await mountServer('${directory}'${id ? `, { id: '${id}' }` : ''});
after(() => server.stop());

test('a member of the organization can call ${operation}', async () => {
  const member = server.as(identity({ organization: 'org-1' }));
  assert.deepEqual(await ${call('member')}({ title: 'First' }), {
    title: 'First',
    organizationId: 'org-1',
  });
});

test('a member of another organization works in that organization only', async () => {
  const other = server.as(identity({ user: 'user-2', organization: 'org-2' }));
  assert.equal((await ${call('other')}({ title: 'Theirs' })).organizationId, 'org-2');
  // A page loaded for org-1 cannot write once the session has moved to org-2.
  await assert.rejects(${call('other')}({ title: 'Stale' }, { organizationId: 'org-1' }), {
    code: 'CONFLICT',
  });
});

test('a signed-out caller is refused', async () => {
  const anonymous = server.as(identity({ user: null }));
  await assert.rejects(${call('anonymous')}({ title: 'Nope' }), { code: 'UNAUTHORIZED' });
});
`;
}

/**
 * A headless test of one app plugin (`bitakit add test`), run from the app root with `node --test`.
 * `directory` is the plugin folder relative to that root; `id` is only needed when the folder is
 * not under a `plugins` directory. `shellSlots` are the Shell slots its Actions are placed in:
 * without Shell in the test, a stand-in has to own them or startup fails.
 */
export function testFile(plugin, { directory, id, shellSlots = [] }) {
  const options = [
    ...(id ? [`id: '${id}'`] : []),
    ...(shellSlots.length ? ['plugins: [shell]'] : []),
  ];
  const slots = shellSlots.map(
    (slot) =>
      `${/^[A-Za-z_$][\w$]*$/.test(slot) ? slot : `'${slot}'`}: defineSlot({ accepts: 'actions' })`,
  );
  const shell = shellSlots.length
    ? `
// ${plugin} places Actions in Shell slots; this stand-in owns them so the plugin starts without Shell.
const shell = definePlugin({
  id: 'shell',
  slots: ${slots.length === 1 ? `{ ${slots[0]} }` : `{\n    ${slots.join(',\n    ')},\n  }`},
});
`
    : '';
  return `import assert from 'node:assert/strict';
import test from 'node:test';
${shellSlots.length ? "import { definePlugin, defineSlot } from '@bitakit/core';\n" : ''}import { mountPlugin } from '@bitakit/core/testing';
${shell}
test('the ${plugin} plugin starts headlessly', async () => {
  const plugin = await mountPlugin('${directory}'${options.length ? `, { ${options.join(', ')} }` : ''});
  try {
    assert.equal(plugin.runtime.isReady(plugin.id), true);
  } finally {
    await plugin.stop();
  }
});
`;
}

export function configFile(name) {
  return `import { defineConfig } from '@bitakit/core';

// Read as config.plugin.get('${name}.enabled', true) in contributions, or app.config.<plugin>.${name}.
export default defineConfig({
  defaults: { enabled: true },
});
`;
}

/** `installers/<kind>.ts` (or `server/installers/<kind>.ts`): installs a contribution kind; the file name is the kind. */
export function installerFile(kind, server) {
  return `import { defineInstaller } from '@bitakit/core${server ? '/server' : ''}';

// Installs the contribution kind "${kind}": every enabled plugin's files of that kind arrive here at start
// (values), each with the plugin that contributed it (context.module). Return the cleanup.
export default defineInstaller<'${kind}'>((values, { module }) => {
  const installed = [...values];
  void module;
  return () => {
    installed.length = 0;
  };
});
`;
}
