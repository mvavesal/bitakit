# @bitakit/shell

![BitaKit Shell. Give your app a shared layout.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/shell.webp)

The application frame for BitaKit apps: sidebar and navbar frames that render navigation
actions and plugin slots, a centered or split frame for sign-in pages, page layouts, appearance
settings projected onto the document, the pre-paint theme script, standalone page states and the
shared notification surface. An app picks its frame with options; a frame built differently is
a file or a package that arranges the same parts (see [Frames](#frames)).

Shell declares its settings with `defineSettings` and supplies its Themes and Layout pages through
`ui.settings.component`; `@bitakit/app-preferences` supplies the surrounding settings shell. Navigation, slots and settings come from the
`@bitakit/ui` hooks, and every visual part is built from the central components in
`@bitakit/ui/components` with the host's theme tokens.

## Setup

Add `@bitakit/shell` to the app dependencies. Discovery installs `shellPlugin`, imports
`styles.css` through `bitakit.gen.css` and adds the declared slots to `SlotMap`. Place the
frame in the app layout and the theme script in the root layout:

```tsx
// src/app/layout.tsx
import type { ReactNode } from 'react';
import { ShellThemeScript } from '@bitakit/shell';
import { BitaKitProvider } from '../bitakit.gen';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ShellThemeScript />
      </head>
      <body>
        <BitaKitProvider>{children}</BitaKitProvider>
      </body>
    </html>
  );
}

// src/app/(app)/layout.tsx
import { AppShell } from '@bitakit/shell';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
```

Load `@bitakit/shell/locales/<lang>.json` with the other package catalogs. Without discovery,
add `shellPlugin(options)` to the plugins of `BitaKitRuntimeProvider` yourself.

## Options

Options live in `src/configs/shell.ts`, which discovery passes to the factory:

```ts
import { defineConfig } from '@bitakit/core';
import type { ShellOptions } from '@bitakit/shell';

export default defineConfig({
  defaults: {
    navigationSlot: 'shell.navigation',
    presets: [{ id: 'ocean', label: 'Ocean' }],
    frame: { navigation: 'sidebar', sidebar: 'floating', sidebarCollapse: 'icons' },
    auth: { layout: 'split', form: 'end' },
  } satisfies ShellOptions,
});
```

| Option           | Default                  | Meaning                                                                                |
| ---------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| `navigationSlot` | `'shell.navigation'`     | Explicit Action slot rendered by the frame                                             |
| `themes`         | none                     | Additional theme objects, beside the bundled ones and `src/themes/*.json`              |
| `pluginThemes`   | none                     | Themes of plugins by plugin ID; discovery fills it from their `themes/<id>.json`       |
| `presets`        | none                     | Theme presets offered next to `default`; see [Theme presets](#theme-presets)           |
| `frame`          | an inset sidebar, left   | The frame the app starts with, and whether people may change it; see [Frames](#frames) |
| `auth`           | `{ layout: 'centered' }` | The frame of sign-in pages; see [Frames](#frames)                                      |

`shellOptions` is the zod schema of these options (`defineConfig({ schema: shellOptions })`
works too). The factory validates its input and throws an error that names the invalid key;
options that no longer exist fail the same way.

## AppShell

`<AppShell>` renders Shell's own frame as people chose it under Settings → Layout, starting from
the app's `frame` option (`useShellFrame()` returns it):

- **Sidebar**: the vertical navigation with the `sidebar.header` and `sidebar.footer` slots, a
  drawer below 768 px. Above the page, the top bar with the sidebar trigger and `header`. Its
  surface is `inset` (the page is a card beside it), `floating` (the sidebar is a card of its
  own) or `classic` (flush with the window's edge); it sits `left` or `right`; collapsed it is
  `hidden` or a column of `icons` that show each entry's title as a tooltip.
- **Navbar**: one bar with `brand` at the start, the navigation menu and `account` at the end.
  The links follow the brand (`inline`), have a row of their own under the bar (`stacked`) or
  take the bar's middle (`centered`). From 768 px they never wrap and scroll sideways when they
  do not fit; below 768 px a menu button opens the same links in the Shell drawer (`drawerId`
  `navigation`).

Both layouts keep the page at the same position in the tree, so switching does not remount it
or lose unsaved input. The top bar renders the `app-bar.end` slot in both layouts. Below
1024 px, when the start of the bar (menu button, brand, `header`) and its end (`app-bar.end`,
toolbar, `shell.header.end`, `account`) do not fit side by side, the end moves to a line of its
own and wraps its controls there; no control covers another. Text in the start wraps first.

| Prop             | Meaning                                                                      |
| ---------------- | ---------------------------------------------------------------------------- |
| `navigationSlot` | Action slot; defaults to the `navigationSlot` option                         |
| `brand`          | Sidebar header (sidebar layout) or start of the top bar (navbar layout)      |
| `account`        | Sidebar footer (sidebar layout) or end of the top bar (navbar layout)        |
| `header`         | Next to the sidebar trigger (sidebar layout), for example the page title     |
| `components`     | `{ Sidebar?, TopBar?, Content?, NavigationItem? }` replacing parts wholesale |
| `layout`         | The layout family instead of the page's, for framework files: `'error'`      |

Navigation entries are bound actions from `useNavigation(slotName)`: actions with an `href`
render as links (the framework link for internal paths), the others as buttons. The entry
whose `href` matches the current pathname carries `aria-current="page"`.

### Page layouts

Plugin pages choose a layout family with `export const layout = '<family>'`, or with a list
such as `['auth', 'app']`: the first family the app has. `AppShell` reads the resolved family
through `useCurrentPage()` (or its `layout` prop):

- `blank` renders the page without a frame; no export or `app` renders the frame.
- Every other family is the replaceable part `layout.<family>`, a single slot. Shell declares
  `layout.auth` (default `ShellAuthLayout`: a centered column with `shell.brand`, or the page
  beside a panel with the `auth` option's `layout: 'split'`), `layout.error`
  (`ShellErrorLayout`) and `layout.full-page` (`ShellFullPage`). A family the app invents
  (`src/layouts/onboarding.tsx`) is declared by discovery and falls back to the frame.
- A layout file replaces the default and receives the page as `children`: the app's
  `src/layouts/<family>.tsx` (variant `default`) or `src/layouts/<family>/<variant>.tsx`, or a
  plugin's `ui/layouts/...`. The app's file beats plugins; several candidates need
  `choose: { 'layout.<family>': '<variant>' }` in `bitakit.config.ts`. A layout may render its
  own `<AppShell>`, which then draws the frame.
- `layout.app` replaces the whole frame of normal pages. The occupant renders inside the
  frame's `SidebarProvider`, so it can compose `AppShell.Sidebar`, `.TopBar` and `.Content`;
  [Frames](#frames) lists the parts and what a frame has to show.
- An unknown family throws with the files that would add it; startup already rejects plugin
  pages that name one.

### Parts

`AppShell.Sidebar`, `AppShell.TopBar`, `AppShell.Content` and `AppShell.NavigationItem` are the
parts of the default frame. When the children of `<AppShell>` include a part, `AppShell`
renders the children as given instead of the default parts:

```tsx
<AppShell>
  <AppShell.Sidebar header={<AppLogo />} footer={<AccountMenu />} />
  <AppShell.Content topBar={<AppShell.TopBar header="Reports" />}>{children}</AppShell.Content>
</AppShell>
```

| Part                      | Props                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `AppShell.Sidebar`        | `navigationSlot?`, `header?` (before the slot), `footer?` (after the slot), `variant?`, `side?`, `collapse?`        |
| `AppShell.TopBar`         | `navigationSlot?`, `brand?`, `header?`, `end?` (after the `app-bar.end` slot), `layout?`, `navbar?`, `sidebarSide?` |
| `AppShell.Content`        | `topBar?` (above the page inside the content area), `children`                                                      |
| `AppShell.NavigationItem` | `item` (bound action), `active`, `layout` (`'sidebar'` or `'navbar'`)                                               |

`variant`, `side` and `collapse` of the sidebar, and `layout`, `navbar` and `sidebarSide` of the
top bar, default to `useShellFrame()`. In a frame that replaces Shell's that is the app's `frame`
option, not people's Layout settings: the Layout page offers none of them then. A frame that
names them keeps its look whatever the options say.

Each part reads its data from the hooks, so it also works in a hand-written frame inside the
standard `SidebarProvider`. Parts and `components` overrides are client components; a layout
that customizes them is a `'use client'` file. Define the `components` map outside render.

### A layout from the hooks

The hooks give a layout everything the Shell renders, without any Shell part:

```tsx
'use client';
import { Action, useNavigation, useSlot, useSetting } from '@bitakit/ui';

export default function MinimalLayout({ children }: { children: ReactNode }) {
  const { items, isActive } = useNavigation();
  const footer = useSlot('sidebar.footer', { payload: { collapsed: false } });
  const layout = useSetting('shell.layout').value;
  return (
    <div data-layout={layout}>
      <nav aria-label="Main navigation">
        {items.map((item) => (
          <Action key={item.key} id={item}>
            {item.href === undefined ? (
              <button type="button" />
            ) : (
              <a aria-current={isActive(item.href) ? 'page' : undefined} />
            )}
          </Action>
        ))}
      </nav>
      <main>{children}</main>
      {footer.items.map(({ key, component: Contribution }) => (
        <Contribution key={key} payload={footer.payload} />
      ))}
    </div>
  );
}
```

`examples/composition.tsx` shows a layout from the parts and one from the hooks.

## Frames

A frame is what surrounds every page. Three steps, from the least work to the most:

1. **Options.** Shell's own frame covers the usual ones. The `frame` option sets the app's
   start values, and each is a setting people change under Settings → Layout:

   | `frame` option    | Values, default first           | Setting                 |
   | ----------------- | ------------------------------- | ----------------------- |
   | `navigation`      | `sidebar`, `navbar`             | `shell.layout`          |
   | `sidebar`         | `inset`, `floating`, `classic`  | `shell.sidebar`         |
   | `sidebarSide`     | `left`, `right`                 | `shell.sidebarSide`     |
   | `sidebarCollapse` | `hidden`, `icons`               | `shell.sidebarCollapse` |
   | `navbar`          | `inline`, `stacked`, `centered` | `shell.navbar`          |
   | `userChoice`      | `true`, `false`                 | none                    |

   `userChoice: false` keeps the frame as configured: Settings → Layout offers none of these
   settings, and a value a person stored earlier is not used. The `auth` option is the frame of
   sign-in pages: `layout: 'centered'` (default) or `'split'`, which shows the page in one half
   and, from 1024 px, a panel in the other; `form: 'start' | 'end'` is the side the page takes.
   The panel shows what fills the `shell.auth.aside` slot, otherwise the page's picture:
   `picture` is an address (`'/sign-in.jpg'`) or `{ src, alt, title, text }`, whose title and
   text show over its lower edge, and `pictures` gives single pages their own, keyed by the
   last segment of the page's path (`{ 'sign-up': '/join.jpg' }`). The split frame is the
   page's surface: it marks the page `data-auth-surface="flat"` (`flatAuthSurface`), and a
   `Card` of `@bitakit/ui/components` inside shows flat; sign-in packages flatten their own
   forms. A frame that puts the page on a card instead of the background names that card's
   colors on the marked element (`--auth-surface`, `--auth-surface-foreground`). Frames of
   other packages show the configured picture with `useShellAuthPicture()` and
   `AppShell.Picture`. Its title and text sit on frosted glass; `AppShell.PictureCaption` puts
   them over a video, and `glassSurface` marks a control over a picture the same way. A
   sign-in look with content of its own (slides, quotes, a video) keeps Shell's split frame
   and hands the panel that content: `<AppShell.AuthLayout layout="split" aside={…}>`.

2. **A package.** A frame that is built differently (a rail, a page without navigation on
   screen, a cover picture behind the sign-in form) can come from a plugin package: its
   `ui/layouts/app.tsx` is a candidate for `layout.app`, `ui/layouts/auth.tsx` for
   `layout.auth`, and `ui/slots/screen.<name>.tsx` for a screen. The only candidate of a part
   renders as soon as the package is installed. With several, Shell's own stays until
   `npx bitakit shell use <package>` chooses one (`--all` for every part a package fills);
   `npx bitakit shell` lists the candidates and says which one renders.

3. **A file of the app.** `src/layouts/app.tsx` wins over every package the app has not chosen.
   A choice in `bitakit.config.ts` wins over the file: after `npx bitakit shell use <package>`,
   run `npx bitakit shell reset` so the app's own file renders.

While something replaces `layout.app`, Settings → Layout offers no frame settings: they
describe Shell's own frame.

### Write a frame

A frame for `layout.app` receives the page alone (`{ children }`) and arranges Shell's parts.
It renders inside Shell's `SidebarProvider`.

| Part or hook                                      | What it gives a frame                                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `AppShell.Sidebar`, `.TopBar`, `.Content`         | Shell's own parts, with their look named by props (see [Parts](#parts))                                         |
| `AppShell.Surface`, `AppShell.Footer`             | The page's spacing with `shell.content.before` and `.after`, and the `shell.footer` slot                        |
| `AppShell.Brand`, `.Account`, `.Header`           | What the app handed to `<AppShell brand account header>`: one node each, rendered in one place                  |
| `AppShell.Toolbar`                                | The `shell.toolbar` Actions                                                                                     |
| `AppShell.NavigationItem`, `useShellNavigation()` | One entry as Shell draws it; the entries of the app's navigation slot for a frame that draws its own            |
| `AppShell.Drawer`                                 | A panel behind a control, for a frame that keeps its navigation there                                           |
| `useShellParts()`                                 | Which of `brand`, `account` and `header` the app handed in: a control exists only when it has something to hold |
| `useShellFrame()`                                 | The frame options in effect: people's Layout settings, or the app's `frame` option in a replaced frame          |

```tsx
// src/layouts/app.tsx (in a plugin or a package: ui/layouts/app.tsx)
'use client';
import type { ReactNode } from 'react';
import { PluginSlot } from '@bitakit/ui';
import {
  AppBar,
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuList,
} from '@bitakit/ui/components';
import { AppShell, useShellNavigation } from '@bitakit/shell';

// The frame of every normal page: one bar, the navigation in a row under it, then the page.
export default function TopBarFrame({ children }: { children?: ReactNode }) {
  const { items, isActive } = useShellNavigation();
  return (
    <div className="flex min-h-svh w-full min-w-0 flex-col">
      {/* AppBar renders the app-bar.end slot itself. */}
      <AppBar
        left={
          // One wrapping row: the start of the bar never makes the page wider than a phone.
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <AppShell.Brand />
            <PluginSlot name="shell.brand" />
            <PluginSlot name="shell.header.start" />
            <AppShell.Header />
          </div>
        }
        center={<PluginSlot name="shell.header.center" />}
        right={
          <>
            <AppShell.Toolbar />
            <PluginSlot name="shell.header.end" />
            <AppShell.Account />
          </>
        }
        bottom={<PluginSlot name="shell.header.rows" />}
      />
      <NavigationMenu
        viewport={false}
        aria-label="Main navigation"
        className="max-w-full justify-start px-4 py-1"
      >
        <NavigationMenuList className="flex-wrap justify-start gap-1">
          {items.map((item) => (
            <NavigationMenuItem key={item.key}>
              <AppShell.NavigationItem item={item} active={isActive(item.href)} layout="navbar" />
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
      </NavigationMenu>
      <AppShell.Surface>{children}</AppShell.Surface>
      <AppShell.Footer />
    </div>
  );
}
```

This frame keeps the rules below at a desktop width, on a phone and right-to-left: the start of
its bar and its navigation wrap instead of making the page wider than the screen.

### What every frame shows

Features never name a frame: they put Actions and components into slots, and the app hands its
brand and account menu to `<AppShell>`. So every frame has to show the same places, or what was
put there disappears without an error. `shellPlaces` lists them:

| Family        | Slots                                                                                                                                                                 | Nodes              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `layout.app`  | `shell.navigation`, `shell.toolbar`, `shell.brand`, `shell.header.start`, `.center`, `.end`, `.rows`, `app-bar.end`, `shell.content.before`, `.after`, `shell.footer` | `brand`, `account` |
| `layout.auth` | `shell.brand`                                                                                                                                                         | none               |

A frame for the app's pages keeps six rules:

- It shows every place, every navigation entry and toolbar Action, and the page.
- It shows each of them once: a component with state is never mounted twice.
- Every navigation entry and toolbar Action on screen is reachable with the Tab key.
- The page sits inside `AppShell.Surface`, so the content width setting and the places around
  the page apply.
- It draws no link of its own: navigation is the app's slot.
- Nothing is wider than the screen, at a desktop width, on a phone and right-to-left.

A frame may keep its navigation, and what shares its panel, behind a control: on a phone or at
every width. The `sidebar.*` slots and the `header` node are not in the list: Shell's own frames
do not show them everywhere either. A sign-in frame shows the `shell.brand` slot and the page;
the app's brand and account have no place before sign-in.

## Slots

| Slot               | Rendered by                                                              |
| ------------------ | ------------------------------------------------------------------------ |
| `shell.navigation` | Sidebar/navbar Action items (`slots: ['shell.navigation']`)              |
| `shell.toolbar`    | Standard Action buttons/links before `shell.header.end`, in both layouts |
| `app-bar.end`      | The top bar in both layouts (`AppBar`)                                   |
| `sidebar.header`   | `AppShell.Sidebar`, after the `header` prop                              |
| `sidebar.footer`   | `AppShell.Sidebar`, before the `footer` prop                             |
| `shell.auth.aside` | The panel beside the page in a split sign-in frame                       |
| `layout.*`         | Single slots: the frame of a layout family (see Page layouts)            |
| `screen.*`         | Single slots: the page states (see Replaceable screens)                  |

For a toolbar Action, set `slots: ['shell.toolbar']` on its `defineAction` declaration. Shell
uses the existing Action binding for its title, icon, badge, visibility, disabled and pending
state; `href` Actions render as native links. No widget file is needed. The first toolbar
Action is the bar's primary button, the others are outlined; on phones an Action with an icon
shows the icon alone and keeps its title for screen readers.

Navigation entries and toolbar Actions show the Action's `badge` (a count or short text) after
the title with `ActionBadge` from `@bitakit/ui/components`: at the row's end in the sidebar,
beside the title in the navigation bar and its phone drawer. `0`, `''` and `undefined` show
nothing. A replacement `NavigationItem` reads `item.badge` and renders `ActionBadge` itself.

For custom content, a plugin contributes with `ui/slots/<slot>.tsx` (order with `export const order`). The sidebar
slots are not rendered in the navbar layout; contributions that must always be visible belong
in `app-bar.end`. The plugin owns typed `defineSlot` contracts; manifest names are legacy discovery hints.

## Appearance settings

Shell declares its settings once and presents two pages in the `appearance` category:
**Themes** at `/settings/theme` for color scheme, theme selection and personal copies, and
**Layout** at `/settings/layout` for the frame (navigation, then the sidebar's or the navigation
bar's look, whichever shows), content width, density and notification position.
The existing Appearance URL remains valid. Labels come from `shell.settings.*` in the Shell locales.

| Key                     | Scope  | Default       | Values                                                                | Applied as                       |
| ----------------------- | ------ | ------------- | --------------------------------------------------------------------- | -------------------------------- |
| `shell.mode`            | device | `system`      | `light`, `dark`, `system`                                             | `dark` class and `color-scheme`  |
| `shell.layout`          | user   | `sidebar`     | `sidebar`, `navbar`                                                   | `data-shell-layout` on the frame |
| `shell.sidebar`         | user   | `inset`       | `inset`, `floating`, `classic`                                        | The sidebar's surface            |
| `shell.sidebarSide`     | user   | `left`        | `left`, `right`                                                       | The sidebar's side               |
| `shell.sidebarCollapse` | user   | `hidden`      | `hidden`, `icons`                                                     | What a collapsed sidebar leaves  |
| `shell.navbar`          | user   | `inline`      | `inline`, `stacked`, `centered`                                       | Where the bar shows its links    |
| `shell.preset`          | user   | `default`     | `default` and the configured presets                                  | `data-theme-preset`              |
| `shell.contentWidth`    | user   | `contained`   | `contained`, `full`                                                   | `data-shell-content-width`       |
| `shell.density`         | user   | `comfortable` | `comfortable`, `compact`                                              | `data-density`                   |
| `shell.corners`         | user   | `default`     | `default`, `round`, `square`                                          | `data-shell-corners`             |
| `shell.toasts`          | device | `bottom`      | `top start`, `top`, `top end`, `bottom start`, `bottom`, `bottom end` | Toast region placement           |

The defaults of the five frame settings (`shell.layout` to `shell.navbar`) are the app's `frame`
option. The Layout page offers them only while Shell's own frame renders and the app leaves the
choice (`frame.userChoice`); a frame that replaces `layout.app` draws its own.
`shell.preset` exists only when presets are configured. Read and write them like any setting:
`useSetting('shell.layout')`, `settings.shell.mode.get()` in services and actions. The Shell
theme provider sets the class and attributes on `<html>` once values are loaded for the current
identity, follows the system color scheme for `system`, and restores the previous document
state when it unmounts.
`@bitakit/ui/theme.css` styles `data-shell-corners`; the CSS for density and presets comes from
the theme that defines them.

### Theme presets

A preset is CSS, shipped by the host or a package, that overrides the theme tokens under
`[data-theme-preset="<id>"]`. Shell ships none besides `default` (the base tokens). Declare
each preset in the `presets` option; its `label` names it in the settings, and a
`shell.settings.preset.options.<id>` translation wins when a catalog defines one.

```css
:root[data-theme-preset='ocean'] {
  --primary: oklch(0.55 0.15 230);
  --primary-foreground: oklch(0.98 0 0);
}
:root.dark[data-theme-preset='ocean'] {
  --primary: oklch(0.7 0.13 230);
}
```

### Theme files

A theme is one JSON file. To ship one with an app, write `src/themes/<id>.json`; discovery adds
it as the app theme `app:<id>` after the next `npm run typecheck` or build, and users select it
under Settings → Themes. Users exchange the same files with **Download theme** and **Import
theme** on that page; an import opens as an unsaved personal copy. `npx bitakit add theme <id>`
writes a starter file with paired light and dark colors.

A plugin ships themes the same way, in its own `themes/<id>.json`: an app plugin in
`src/plugins/<plugin>/themes/`, a plugin package in its `src/themes/` (`bitakit build` copies the
files to `dist/themes/`). Discovery passes them to Shell's `pluginThemes` option by plugin ID, and
Settings → Themes lists them beside the app's themes as `plugin:<plugin id>:<id>` with the source
"Plugin", so two plugins may use the same id. Installing a package that ships a theme makes it
available, never selected: people choose it, and the app's selection stays as it was. A file
that is not JSON or lacks a string `id` or `name`, or two files of one plugin with the same `id`,
fail generation with the file name.

```json
{
  "$schema": "https://unpkg.com/@bitakit/shell/dist/theme.schema.json",
  "schemaVersion": 1,
  "id": "ocean",
  "name": "Ocean",
  "shared": { "radius": "0.875rem" },
  "light": { "primary": "oklch(0.44 0.1 245)", "primary-foreground": "oklch(0.99 0 0)" },
  "dark": { "primary": "oklch(0.8 0.1 245)", "primary-foreground": "oklch(0.16 0.015 245)" }
}
```

- Token names are the central theme variables without `--` (`background`, `foreground`,
  `primary`, `card`, `border`, `ring`, `radius`, `font-sans`, ...). `dist/theme.schema.json` in
  this package lists every name; omitted tokens inherit the central theme.
- Change colors in pairs (`primary` with `primary-foreground`, `card` with `card-foreground`) and
  check both light and dark.
- Values are CSS colors, lengths, keywords or `var(--<token>)`. Imported files may not use
  `url()`, image functions, CSS escapes, `;`, braces, `<`, `>` or `@`; keep source themes to the
  same rule so they can be shared.
- Check a file with `parseThemeFile(text)` from `@bitakit/shell`: it throws with the location of
  the first problem. The bundled `themes/*.json` of this package are complete examples.

## Pre-paint script

`ShellThemeScript` renders an inline script for `<head>` that applies the stored color scheme
before React hydrates, so dark mode does not flash. It reads the default browser storage of
`shell.mode` (`localStorage['bitakit.settings.device/shell.mode']`, JSON) and falls back to the
system preference. Pass `nonce` under a content security policy. With a server-backed
`settings.storage`, the system scheme applies until the value has loaded.

## Notifications

`app.services.notifications` (contract `notificationService`) shows notifications on HeroUI's
toast queue, the queue that native HeroUI and Better Auth UI components use as well:

```ts
const id = services.notifications.show('files.saved', {
  type: 'success', // 'success' | 'error' | 'info' | 'warning'
  description: 'files.savedDetails',
  values: { name },
  duration: 5000, // milliseconds; 0 keeps it open
});
services.notifications.dismiss(id);
```

Messages and descriptions resolve as translation keys through `i18n` when one is installed;
plain text passes through. In components, `useNotifications()` returns the service once the
runtime is ready. Shell renders the one toast region at the `shell.toasts` placement and routes
action feedback (`success`/`failure` messages) through the same service. Do not pass `notify`
to `BitaKitRuntimeProvider` or render a second `Toast.Provider`.

## Replaceable screens

`NotFoundPage`, `ErrorPage`, `AccessDeniedPage` and `LoadingPage` render the single slots
`screen.not-found`, `screen.error` (payload `{ reset }`), `screen.forbidden` and
`screen.loading`. A contribution (`ui/slots/screen.not-found.tsx` in the app or a plugin)
replaces the whole page state wherever it renders, including call-site props; a failing
replacement falls back to the default. Without a runtime, or without Shell, the defaults render
unchanged. create-app's `src/app/(app)/error.tsx` and `src/app/not-found.tsx` render these
screens.

## Page states

`NotFoundPage`, `ErrorPage`, `LoadingPage` and `AccessDeniedPage` (also from
`@bitakit/shell/pages`) render titled empty states without providers or routing. `ErrorPage`
takes `reset`; children are host-owned links and controls. Use the framework's not-found route
to set the HTTP status.

## Entries

| Entry                              | Content                                                                                                                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@bitakit/shell`                   | `AppShell`, `useShellFrame`, `useShellLayout`, `useShellNavigation`, `useShellParts`, `shellPlaces`, `defaultFrame`, `useNotifications`, `notificationService`, `ShellThemeScript`, `shellPlugin`, `shellOptions`, page states, types |
| `@bitakit/shell/foundation`        | `shellPlugin` as the default export, for discovery                                                                                                                                                                                    |
| `@bitakit/shell/pages`             | The page states                                                                                                                                                                                                                       |
| `@bitakit/shell/theme.schema.json` | JSON Schema of theme files (`$schema` of downloaded themes)                                                                                                                                                                           |
| `@bitakit/shell/styles.css`        | HeroUI styles, the theme's dark variant and the package sources                                                                                                                                                                       |
| `@bitakit/shell/locales/*.json`    | `shell.settings`, `shell.ui` and `shell.pages` catalogs                                                                                                                                                                               |

## Source responsibilities

| Path                                 | Responsibility                                                  |
| ------------------------------------ | --------------------------------------------------------------- |
| `src/plugin.tsx`                     | `shellPlugin`: settings, notification service, providers        |
| `src/options.ts`                     | `ShellOptions`, the `shellOptions` schema and option validation |
| `src/appearance.ts`                  | The Appearance settings declaration and the frame's types       |
| `src/places.ts`                      | `shellPlaces`: what every frame shows                           |
| `src/services/notifications.ts`      | Notification contract and translation at the service boundary   |
| `src/ui/notification-queue.ts`       | The HeroUI toast queue implementation of the contract           |
| `src/ui/providers/theme.tsx`         | Theme projection onto `<html>` and `ShellThemeScript`           |
| `src/ui/providers/notifications.tsx` | Toast region and the runtime notifier                           |
| `src/ui/use-notifications.ts`        | `useNotifications`                                              |
| `src/components/app-shell.tsx`       | `AppShell`, its parts, page layouts and the frame hooks         |
| `src/components/page-states.tsx`     | Standalone page states                                          |
| `src/components/ui/empty.tsx`        | The standard empty-state component used by the page states      |

The composable shadcn `Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`,
`EmptyDescription` and `EmptyContent` are public exports from `@bitakit/shell/pages`.
Compose titles, icons, descriptions and optional actions through children and normal props;
no ShellProvider is required. They inherit the shared theme.

### Theme library foundation

Developer handbook: [Themes and appearance](https://bitakit.app/docs/concepts/theming)
starts with one JSON file; [Theme reference](https://bitakit.app/docs/reference/theming)
covers the manager, Actions, persistence and CSS integration.

The ordinary `themes` service provides `list`, `active`, `select` and `saveCopy`.
Shell includes eight optional themes alongside App default and BitaKit Default, each with light and dark palettes:

| Theme         | Character                                                                     |
| ------------- | ----------------------------------------------------------------------------- |
| Warm Sand     | Warm sand surfaces, terracotta actions and softly squared corners.            |
| Soft Rose     | Muted rose surfaces, berry actions and rounded corners.                       |
| Calm Sage     | Quiet green surfaces, rounded corners and flat controls.                      |
| High Contrast | Strong blue accents, distinct borders, square corners and flat controls.      |
| Slate Flat    | Cool slate colors, small corners and no raised surfaces or control gradients. |

Ocean Blue, Golden Amber and Forest Green add blue, amber and green palettes while inheriting
the rounded corners, gradients and control shadows of BitaKit Default.

App default remains the initial selection and Reset target; it inherits the host app CSS. BitaKit Default is a separate explicit palette. Choose a bundled theme under Appearance → Themes,
or customize it by saving a personal copy. The variants use the existing semantic CSS tokens;
they add no providers, settings or component-specific styles.

`shell.selectTheme` and `shell.saveThemeCopy` are framework actions. Selection and personal
copies share the hidden user setting `shell.themeLibrary`, using Core settings persistence.
Shell options accept an additive `themes` array. Each definition has `schemaVersion: 1`,
`id`, `name`, and optional `shared`, `light`, `dark` CSS-variable maps (without the leading
`--`). Identity includes the source; equal display names remain separate. Saving a copy
requires a fresh personal ID and does not overwrite originals.

The Shell provider projects JSON tokens onto the document root, follows light/dark mode,
and restores previous values when switching or unmounting. App default adds no overrides,
preserving the current app CSS finish. Its existing `shell:default` identity is retained for saved
selections and Reset; the explicit BitaKit palette uses `shell:bitakit`. Menu samples and the
live preview use the app’s light/dark base tokens, sampled before Shell overrides are applied. Shell bundles JSON files from `themes/` during its build. Discovery adds app files from
`src/themes/**/*.json` (relative to the configured app source directory) and the `themes/*.json`
of enabled plugins and installed plugin packages (`pluginThemes`). Adding files requires
regeneration/build; switching and saving personal copies happen at runtime. Duplicate IDs
within a source (for plugins: within one plugin) are errors; equal names across sources remain
separate. The catalog lists Shell's themes, then the app's, the plugins' and the personal ones.

The Themes page places color scheme in a full-width Display section. Below it, theme selection
and an inline copy editor sit beside a live preview on wide screens and above it on narrow screens.
It follows the selected theme or the unsaved draft, and its light/dark controls do not change
the saved color scheme. The preview also includes an interactive Checkbox and RadioGroup,
using the shared theme tokens. Theme menu items show small text, button and radio samples. Radius, shadow and button finish
use the same standard selection cards as color scheme, with an isolated sample inside each.
Font choices show text rendered in the corresponding system family.
The Layout page reads the same settings catalog for the frame, content width, density and notification controls.
The editor composes existing standard cards, inputs and popovers with react-colorful and
Culori color conversion. Colors, radius, surface shadow, font family and raised/flat button finish can be edited;
unexposed tokens in a copied theme are retained. Empty values inherit central CSS. Personal
copies use new IDs and cannot overwrite bundled/app definitions. The pre-paint script still
only restores color scheme; user-scoped themes apply after settings identity resolution.

Custom settings pages receive `renderField(field)` from App Preferences, so Shell reuses
its canonical cards, controls, validation and reset behavior. A settings button beside the
theme selector opens the editor. Personal themes update through `shell.updateTheme`;
bundled/app themes create personal copies. Draft previews scope tokens to sample standard
controls and explicitly pass that scope into the portaled sample dialog, without saving.

The theme editor uses a full-width name, grouped visual choices and a font-family selector.
Only the active light or dark palette is shown; switching it also switches the draft preview.
Color fields use two columns where space permits and a single column on small screens. Existing custom token values remain selectable; choosing a preset is explicit.
Color swatches and CSS values share the standard InputGroup, with a visible swatch border
and copy feedback. Font choices use available system families and do not fetch remote fonts.

Theme choices reuse shared Field selection cards and RadioGroup primitives. Font menus reuse
Button and DropdownMenu radio components. Saving keeps
the editor open; subsequent saves update the personal copy. Disabled shadow tokens project
as a transparent shadow so composed border and focus rings remain visible.

Download and Import buttons beside the theme selector exchange themes as JSON files.
`stringifyThemeFile` writes the shown theme (draft or selection) with `$schema`;
`parseThemeFile` accepts only known tokens and values that load no resources, and the import opens
as an unsaved personal draft with a fresh ID that `shell.saveThemeCopy` saves. The build writes
the same rules to `dist/theme.schema.json` (`scripts/theme-schema.mjs`).

Personal themes can be removed through `shell.deleteTheme` and the existing confirmation
flow. The service rejects deletion of original themes and atomically selects BitaKit
Default when removing the active personal theme. Theme options show source and light
component samples; same-name entries from the same source also show a display ordinal.
Color-picker pointer geometry is a functional circular exception in the central theme.

The theme preview has its own Light/Dark controls. They change draft preview tokens and
the sample dialog only, without writing `shell.mode` or applying the draft to the app.

Sidebar component slots receive `{ payload: { collapsed: boolean } }`. `app-bar.end` has no payload. Use `slots` on Actions for placement; changing `groups` does not change Shell navigation.

## Shared layouts and extension regions

Shell owns `brand`, `header.start/center/end`, `header.rows`, contextual `header.row.start/end`,
`content.before/after`, `footer`, `drawer.header/body/footer`, `navigation.group.before/after`
and optional `state.content/actions` under the `shell.` prefix. Existing `sidebar.header/footer`,
`sidebar.body`, `app-bar.end` and the Action slots `shell.navigation` and `shell.toolbar` remain explicit contracts.
`ShellSurface` is the shared base for `AppShell.Content` and `AppShell.FullPage`; layout
families are the single slots `layout.<family>` (see Page layouts). `blank` remains bare.
Render children once.

Use `AppShell.HeaderRow` with a unique row ID, `AppShell.NavigationGroup` with an explicit Action
slot, and `AppShell.Drawer` with a unique drawer ID. Contributions filter rowId/groupId/drawerId
through `when`; omitting it intentionally selects all occurrences. Radix Sheet retains focus
and modality; side is logical start/end, with explicit/inherited Radix direction.

`PageState`/error helpers accept `content` for composition and optional `surfaceId` for keyed
message/list recovery regions. Core is never required for host-owned fallback/retry. Optional
regions are guarded against missing/stopped runtimes and client render failures. This does not
catch SSR or arbitrary asynchronous errors. Essential recovery stays outside failing plugins.

App Preferences additionally owns `navigation.header`, `navigation.group.before/after` with
`groupId`, and `page.header/before/footer` with `pageId`. Page regions remain inside the existing
page access boundary. Navigation-shell regions are not protected by an individual page boundary.
No second Settings catalog, store, route registry or layout engine is introduced.

Progressive examples and the full region table: [Layouts reference](https://bitakit.app/docs/reference/layouts).

Content width is the user setting `shell.contentWidth`: `contained` (default) keeps the existing
centered `max-w-6xl` surface; `full` uses the available content area. Shell projects it as
`data-shell-content-width` on `<html>`. `ShellSurface`, including sidebar, navbar and full-page
layouts, responds without remounting page content. Auth/error layouts retain their dedicated
widths; custom surfaces opt into this behavior explicitly.
