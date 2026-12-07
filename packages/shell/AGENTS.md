# @bitakit/shell — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/shell`). To
> change the package itself, follow the repository's own AGENTS.md instead.

Shell is the application frame: sidebar or navbar navigation, header, page surface, the frame of
sign-in pages, appearance settings (color scheme, themes, layout, density, corners), toast
notifications and page states. It is a discovered plugin with the ID `shell`; create-app installs
it by default.

## Setup an app already has

- `src/app/(app)/layout.tsx` renders `<AppShell>{children}</AppShell>`; the root layout renders
  `<ShellThemeScript />` in `<head>`. Do not add another frame or theme provider.
- `src/configs/shell.ts` holds the options: `navigationSlot` (default `shell.navigation`),
  `themes` (extra theme objects), `presets` (CSS presets), `frame` and `auth` (the next section).
  Unknown keys fail with their name. `pluginThemes` is filled by discovery; do not set it.
- Shell's settings render under Settings → Themes (`/settings/theme`) and Layout
  (`/settings/layout`) when `@bitakit/app-preferences` is installed.

## Choose the frame: options first

The usual frames are options of Shell. Set them before writing or installing a frame: no file,
no package, and every feature keeps its place.

```ts
// src/configs/shell.ts
import { defineConfig } from '@bitakit/core';
import type { ShellOptions } from '@bitakit/shell';

export default defineConfig({
  defaults: {
    frame: { navigation: 'sidebar', sidebar: 'floating', sidebarCollapse: 'icons' },
    auth: { layout: 'split', form: 'end' },
  } satisfies ShellOptions,
});
```

| Option                  | Values, default first                     | What it is                                                        |
| ----------------------- | ----------------------------------------- | ----------------------------------------------------------------- |
| `frame.navigation`      | `sidebar`, `navbar`                       | Where the navigation is (setting `shell.layout`)                  |
| `frame.sidebar`         | `inset`, `floating`, `classic`            | The sidebar's surface (`shell.sidebar`)                           |
| `frame.sidebarSide`     | `left`, `right`                           | The sidebar's side (`shell.sidebarSide`)                          |
| `frame.sidebarCollapse` | `hidden`, `icons`                         | What a collapsed sidebar leaves (`shell.sidebarCollapse`)         |
| `frame.navbar`          | `inline`, `stacked`, `centered`           | Where the navigation bar shows its links (`shell.navbar`)         |
| `frame.userChoice`      | `true`, `false`                           | Whether people may change the frame under Settings → Layout       |
| `auth.layout`           | `centered`, `split`                       | The frame of sign-in pages (the `auth` family)                    |
| `auth.form`             | `start`, `end`                            | Split: the side the page takes; the other shows the aside slot    |
| `auth.picture`          | an address or `{ src, alt, title, text }` | Split: the picture of the panel when no file fills the aside slot |
| `auth.pictures`         | `{ '<page>': picture }`                   | Split: a picture per page, by the last segment of its path        |

- Each `frame` value is the default of its Layout setting, for people who have not chosen yet.
  With `frame.userChoice: false` the frame stays as configured: Settings → Layout offers none of
  these settings, and a value a person stored earlier is not used.
- A split sign-in frame shows the page in one half and, from 1024 px, a panel in the other:
  the `shell.auth.aside` slot when something fills it (a quote, what the app does), otherwise
  the page's picture (`auth.pictures`, then `auth.picture`); phones show the page alone. The
  form shows flat there (`data-auth-surface="flat"`), without a card of its own.
- The first `shell.toolbar` Action is the bar's primary button; the others are outlined. Put
  the main action first.
- `useShellFrame()` returns the frame as it renders, one field per `frame` option above
  (`navigation`, `sidebar`, `sidebarSide`, `sidebarCollapse`, `navbar`); `useShellLayout()` is
  its `navigation`. While a frame replaces `layout.app` it returns the app's `frame` option, not
  people's stored settings: the parts' look props default to it.

## What it provides

| Kind     | IDs                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Services | `notifications` (`show(message, { type, description, duration })`, `dismiss(id)`), `themes`                                                                                                                                                                         |
| Actions  | `shell.selectTheme`, `shell.saveThemeCopy`, `shell.updateTheme`, `shell.deleteTheme`, `shell.testNotification`                                                                                                                                                      |
| Settings | `shell.mode` (device), `shell.layout`, `shell.sidebar`, `shell.sidebarSide`, `shell.sidebarCollapse`, `shell.navbar`, `shell.contentWidth`, `shell.density`, `shell.corners`, `shell.toasts` (device), `shell.themeLibrary` (hidden), `shell.preset` (with presets) |
| Hooks    | `useShellFrame()`, `useShellLayout()`, `useShellNavigation()`, `useShellParts()`, `useShellAuthPicture()`, `useNotifications()`                                                                                                                                     |
| Pages    | `NotFoundPage`, `ErrorPage`, `AccessDeniedPage`, `LoadingPage`, `PageState` from `@bitakit/shell/pages`                                                                                                                                                             |

## Put things into the frame (list slots)

| Slot                                              | Accepts   | Where                                     |
| ------------------------------------------------- | --------- | ----------------------------------------- |
| `shell.navigation`                                | Actions   | Sidebar menu, or the top menu in navbar   |
| `shell.toolbar`                                   | Actions   | Header, right side                        |
| `shell.header.start` / `.center` / `.end`         | component | Header regions, both layouts              |
| `shell.header.rows`                               | component | Rows under the header                     |
| `app-bar.end`                                     | component | Header, right, before the toolbar         |
| `shell.content.before` / `.after`, `shell.footer` | component | Around every page                         |
| `sidebar.header` / `.body` / `.footer`            | component | Sidebar layout only (`{ collapsed }`)     |
| `shell.brand`                                     | component | Sidebar header, navbar start, auth layout |
| `shell.auth.aside`                                | component | Beside the page in a split sign-in frame  |

A navigation link is an Action: `defineAction({ title: 'Notes', href: '/notes', slots: ['shell.navigation'] })`.
Its `badge` (a count or short text, for example `badge: ({ services }) => unread(services)`) shows
after the title in the sidebar, the navigation bar and the phone drawer, and on toolbar Actions;
`0`, `''` and `undefined` show nothing. A custom `NavigationItem` renders `ActionBadge` itself.
A header widget is a file `src/plugins/<id>/ui/slots/shell.header.end.tsx`. Content that must
show in both layouts goes into header or content slots; `sidebar.*` does not render in navbar.
Below 1024 px the top bar moves its end (`app-bar.end`, toolbar, `shell.header.end`, `account`)
to a line of its own when it does not fit beside the start (menu button, brand, `header`), so
keep header widgets compact and add no CSS that forces the bar onto one row.

## Replace parts (single slots)

Each part renders Shell's default until one contribution replaces it. Write the file and it
wins; the app's own file wins over plugins and packages, but not over a choice in
`bitakit.config.ts` (`npx bitakit shell reset` removes it). A plugin or an installed package that
is the only candidate renders too; with several candidates Shell's default stays until one is
chosen in `bitakit.config.ts` (`choose: { 'layout.auth': 'split' }`), which
`npx bitakit shell use <name>` writes.

| Part               | Replace with                                                         | Default                           |
| ------------------ | -------------------------------------------------------------------- | --------------------------------- |
| `layout.app`       | `src/layouts/app.tsx`: the whole frame for normal pages              | The frame of the `frame` option   |
| `layout.auth`      | `src/layouts/auth.tsx` or `src/layouts/auth/<variant>.tsx`           | The frame of the `auth` option    |
| `layout.error`     | `src/layouts/error.tsx`                                              | Centered page, no navigation      |
| `layout.full-page` | `src/layouts/full-page.tsx`                                          | Page spacing, no frame            |
| `screen.not-found` | `ui/slots/screen.not-found.tsx` (app `src/ui/slots/...` or a plugin) | "Page not found"                  |
| `screen.error`     | `ui/slots/screen.error.tsx`; receives `{ payload: { reset } }`       | "Something went wrong", Try again |
| `screen.forbidden` | `ui/slots/screen.forbidden.tsx`                                      | "Access denied"                   |
| `screen.loading`   | `ui/slots/screen.loading.tsx`                                        | "Loading"                         |

- Pages pick a family with `export const layout = 'auth'` (also `'error'`, `'full-page'`,
  `'blank'` for a bare page, or any family the app adds under `src/layouts/<family>/`). A list
  such as `['auth', 'app']` uses the first family the app has; Shell receives the resolved
  family from `useCurrentPage()`.
- A layout receives `{ children }`, the page; it can compose `AppShell.Sidebar`,
  `AppShell.TopBar`, `AppShell.Content`, `AppShell.AuthLayout` and `AppShell.ErrorLayout`.
  `AppShell.AuthLayout` takes `layout`, `form`, `picture` and `aside` (the split panel's content
  instead of the `shell.auth.aside` slot and the picture), so a sign-in look with slides, quotes
  or a video keeps Shell's split frame. Text and controls over a picture or a video use frosted
  glass: `AppShell.PictureCaption` for a title and text, `glassSurface` on a control.
- Framework files pass the family directly: `<AppShell layout="error"><NotFoundPage /></AppShell>`.
- A screen replacement renders wherever the page state renders (catch-all route, `error.tsx`,
  `not-found.tsx`) and replaces the call-site title and description too.
- `npx bitakit add layout auth/split` scaffolds a layout; `npx bitakit slots` shows which
  candidate renders each part.
- `npx bitakit shell` lists the frames the app can pick from and which one renders;
  `shell use <name>` takes a candidate (`plugin:variant`, a plugin, a variant) or an installed
  package's name, `--part layout.auth` names another part, `--all` chooses every part a plugin or
  package fills, and `shell reset` removes the choice (the app's own file, the only candidate or Shell's
  default renders again).
- While something replaces `layout.app`, or with `frame.userChoice: false`, Settings → Layout
  offers no frame settings: they describe Shell's own frame.

## A frame of your own (`layout.app`)

Write one only when the options above cannot describe the frame (a rail, a page without
navigation on screen). The file receives the page alone and arranges Shell's parts; it renders
inside Shell's `SidebarProvider`.

| Part or hook                                      | What it gives a frame                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AppShell.Sidebar`, `.TopBar`, `.Content`         | Shell's own parts. `Sidebar` takes `variant`, `side`, `collapse`; `TopBar` takes `layout`, `navbar`, `sidebarSide`: name them, so settings the frame does not offer cannot change it |
| `AppShell.Surface`, `AppShell.Footer`             | The page's spacing with `shell.content.before` / `.after`, and the `shell.footer` slot                                                                                               |
| `AppShell.Brand`, `.Account`, `.Header`           | What the app handed to `<AppShell brand account header>`; one node each, render each in one place                                                                                    |
| `AppShell.Toolbar`                                | The `shell.toolbar` Actions                                                                                                                                                          |
| `AppShell.NavigationItem`, `useShellNavigation()` | One navigation entry as Shell draws it; the entries of the app's navigation slot (`items`, `isActive(href)`) for a frame that draws its own                                          |
| `AppShell.Drawer`                                 | A panel behind a control (`id`, `title`, `trigger`, `side`), for a frame that keeps its navigation there                                                                             |
| `useShellParts()`                                 | Which of `brand`, `account`, `header` the app handed in, for a control that exists only when it has something to hold                                                                |

Features never name a frame, so a frame has to show what Shell's own shows. `shellPlaces`
(exported) lists it: for `layout.app` the slots `shell.navigation`, `shell.toolbar`,
`shell.brand`, `shell.header.start`, `.center`, `.end`, `.rows`, `app-bar.end`,
`shell.content.before`, `.after`, `shell.footer` and the nodes `brand` and `account`; for
`layout.auth` the `shell.brand` slot.

- Show each place once (a component with state must not be mounted twice), every navigation
  entry and toolbar Action reachable with the Tab key, and the page inside `AppShell.Surface`.
- Draw no link of the frame's own: navigation is the app's slot.
- Nothing wider than the screen, at a desktop width, on a phone and right-to-left. A frame may
  keep its navigation, and what shares its panel, behind a control.
- A frame that leaves a place out hides what features put there, without an error.

## Themes

A theme is JSON in `src/themes/<id>.json` with `$schema`
`https://unpkg.com/@bitakit/shell/dist/theme.schema.json`; see "Theme files" in the README.
`npx bitakit add theme <id>` writes a starter. Change colors in pairs (`primary` and
`primary-foreground`) for light and dark; no `url()`. Users also download and import theme files
on the Themes page.

- A plugin ships themes in its own `themes/<id>.json` (a plugin package in `src/themes/`; the
  build copies them to `dist/themes/`). Settings → Themes offers them as `plugin:<plugin id>:<id>`
  with the source "Plugin". An installed theme is offered, never selected for the app.

## Rules

- Read and write appearance through settings (`useSetting('shell.layout')`), never the DOM.
- Show messages with `useNotifications().show(...)` or an Action's `success`/`failure`.
- Do not wrap pages in a second `AppShell`; layouts may render one when they need the frame.
- Use the standard components from `@bitakit/ui/components` and the theme tokens; no local styles.

## More

README sections: Options, AppShell, Frames, Slots, Appearance settings, Theme files,
Notifications, Page states.

The built `foundation.slots.json` also records the static runtime ID `shell`. Discovery uses
that generated evidence for binding checks; it does not derive membership from the npm scope.

Content width is the user setting `shell.contentWidth`: `contained` (default) keeps the existing
centered `max-w-6xl` surface; `full` uses the available content area. Shell projects it as
`data-shell-content-width` on `<html>`. `ShellSurface`, including sidebar, navbar and full-page
layouts, responds without remounting page content. Auth/error layouts retain their dedicated
widths; custom surfaces opt into this behavior explicitly.
