# Layouts, screens and other replaceable parts

Use this when the user wants another look for a group of pages (sign-in, onboarding, error
pages), a different frame for the whole app, their own 404 or error screen, or a part of a
feature that other plugins may replace. One mechanism covers all of them: a **single slot** is a
replaceable part. Its owner renders a default; a file in your app or plugin replaces it.

## Start with Shell's options

The usual frames need no file. A sidebar on the other side, a floating sidebar that collapses to
icons, a navigation bar with centered links, a sign-in page beside a picture: these are options
of `@bitakit/shell` in `src/configs/shell.ts`.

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

| Option                  | Values, default first                           |
| ----------------------- | ----------------------------------------------- |
| `frame.navigation`      | `sidebar`, `navbar`                             |
| `frame.sidebar`         | `inset`, `floating`, `classic`                  |
| `frame.sidebarSide`     | `left`, `right`                                 |
| `frame.sidebarCollapse` | `hidden`, `icons`                               |
| `frame.navbar`          | `inline`, `stacked`, `centered`                 |
| `frame.userChoice`      | `true`, `false`                                 |
| `auth.layout`           | `centered`, `split`                             |
| `auth.form`             | `start`, `end`                                  |
| `auth.picture`          | `'/sign-in.jpg'` or `{ src, alt, title, text }` |
| `auth.pictures`         | the same per page: `{ 'sign-up': '/join.jpg' }` |

- Each `frame` value is where the app starts; people change it under Settings → Layout. Set
  `frame.userChoice: false` when the user wants one fixed frame: the settings are then not
  offered.
- A split sign-in frame shows the page in one half and, from 1024 px, a panel in the other:
  the `shell.auth.aside` slot when a file fills it (`src/ui/slots/shell.auth.aside.tsx`),
  otherwise the page's picture. A picture is an address in `public/` or a full URL, or
  `{ src, alt, title, text }` (title and text show over the picture); `pictures` is keyed by
  the last segment of the page's path (`sign-in`, `sign-up`, `forgot-password`) and falls back
  to `picture`. Ask for `alt` only when the picture shows something people need to know.
- Keep any option the file already has (`navigationSlot`, `presets`). Unknown keys stop startup
  with their name.

Replace a part only when the options cannot describe what the user wants.

## Which part to replace

| The user wants                                 | Part (single slot)                   | File                                                          |
| ---------------------------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Another frame for sign-in, sign-up and similar | `layout.auth`                        | `src/layouts/auth.tsx`                                        |
| Another frame for every normal page            | `layout.app`                         | `src/layouts/app.tsx`                                         |
| Another frame for error pages                  | `layout.error`                       | `src/layouts/error.tsx`                                       |
| A new kind of page, such as onboarding         | `layout.onboarding`                  | `src/layouts/onboarding.tsx` (declared automatically)         |
| Their own 404 page                             | `screen.not-found`                   | `src/ui/slots/screen.not-found.tsx` or a plugin's `ui/slots/` |
| Their own error page                           | `screen.error`                       | `ui/slots/screen.error.tsx`                                   |
| Their own access-denied or loading page        | `screen.forbidden`, `screen.loading` | `ui/slots/screen.<name>.tsx`                                  |
| A part of a feature that others may replace    | `<plugin>.<part>`                    | `slots/<part>.ts` with `policy: 'single'`                     |

The `layout.*` and `screen.*` parts come from `@bitakit/shell`; its `AGENTS.md` lists the
defaults. Run `npx bitakit slots` to see every part and which candidate renders it.

## Put pages into a layout family

A page names its family; the family's layout wraps it.

```tsx
// src/plugins/account/ui/pages/login.tsx — served at /account/login
'use client';
import { PageHeader } from '@bitakit/ui/components';

export const layout = 'auth';

export default function LoginPage() {
  return <PageHeader title="Sign in" subtitle="Welcome back." />;
}
```

- Shell ships defaults for `auth` (a centered column with the brand, or the split frame of the
  `auth` option), `error` and `full-page`; `app` (or no export) is the normal frame and `blank`
  renders the page bare.
- Any other name is a new family: add `src/layouts/<family>.tsx`, and discovery declares it.
  A page that names a family nobody provides stops startup with the files to add.
- A list names families in order of preference: `export const layout = ['auth', 'app']`
  renders in `auth` where the app has it and in the normal frame elsewhere. Use it in a package
  whose page should join a family only some apps provide.
- Better Auth UI's sign-in pages (`/auth/*`) name `['auth', 'app']`, so Shell's sign-in frame or
  an installed one reaches them; `authLayout` in `src/configs/better-auth-ui.ts` overrides it.
  Releases of that package before this default render them in the app frame unless
  `authLayout: 'auth'` is set: check that line first when a sign-in frame "does nothing".

## Replace a layout

```sh
npx bitakit add layout auth/split
```

```tsx
// src/layouts/auth/split.tsx — a variant of the auth family
import type { ReactNode } from 'react';

// The sign-in frame: a brand panel next to the form on wide screens.
export default function AuthSplitLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="hidden bg-primary lg:block" />
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
```

- A layout receives the page as `children`; give `children` an optional type.
- `src/layouts/auth.tsx` is the variant `default`; `src/layouts/auth/<variant>.tsx` adds named
  variants. A plugin keeps its layouts in `ui/layouts/` (`--plugin <id>`).
- One candidate renders automatically. With several, choose one:

  ```ts
  // bitakit.config.ts
  import { defineBitaKit } from '@bitakit/discovery';

  export default defineBitaKit({ choose: { 'layout.auth': 'split' } });
  ```

## Replace the whole frame

`src/layouts/app.tsx` replaces Shell's frame for every normal page. It receives the page alone
and arranges Shell's parts, so navigation, slots and the page spacing keep working:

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

| Part or hook                                      | What it gives the frame                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| `AppShell.Sidebar`, `.TopBar`, `.Content`         | Shell's own parts; props name their look (`variant`, `side`, `collapse`)        |
| `AppShell.Surface`, `AppShell.Footer`             | The page's spacing with `shell.content.before/after`, and `shell.footer`        |
| `AppShell.Brand`, `.Account`, `.Header`           | What `src/app/(app)/layout.tsx` hands to `<AppShell brand account header>`      |
| `AppShell.Toolbar`                                | The `shell.toolbar` Actions                                                     |
| `AppShell.NavigationItem`, `useShellNavigation()` | One entry as Shell draws it; the app's navigation entries (`items`, `isActive`) |
| `AppShell.Drawer`                                 | A panel behind a control (`id`, `title`, `trigger`), for navigation kept there  |
| `useShellParts()`                                 | Which of `brand`, `account`, `header` the app handed in                         |

A frame has to show what Shell's own shows, because features never name a frame. Leaving a
place out hides what a feature put there, without an error.

- Every place of `shellPlaces.app` (exported by `@bitakit/shell`): the slots
  `shell.navigation`, `shell.toolbar`, `shell.brand`, `shell.header.start`, `.center`, `.end`,
  `.rows`, `app-bar.end`, `shell.content.before`, `.after`, `shell.footer`, and the app's
  `brand` and `account`.
- Each once: `AppShell.Brand`, `.Account` and `.Header` are one node each, so render each in one
  place and never in two that CSS switches between.
- Every navigation entry and toolbar Action reachable with the Tab key; the page inside
  `AppShell.Surface`; no link of the frame's own; nothing wider than the screen on a phone
  (let the bar wrap) and right-to-left.
- A frame may keep its navigation behind a control (`AppShell.Drawer`), on a phone or always.
- While a file replaces `layout.app`, Settings → Layout offers no frame settings.

## Offer a frame as a shell, and switch shells

A shell is a plugin whose only job is the frame. Put the frame into the plugin instead of the app:
`src/plugins/<shell>/ui/layouts/app.tsx` is the candidate `<shell>:default`, and
`ui/layouts/app/<variant>.tsx` is `<shell>:<variant>`. A shell may offer the sign-in frame too
(`ui/layouts/auth.tsx`) and screens (`ui/slots/screen.<name>.tsx`). A plugin package ships the
same folders, so a shell can be installed from npm or a marketplace.

Look at the frames an app has and pick one:

```sh
npx bitakit shell                        # what renders, the candidates, the choice
npx bitakit shell use <name>             # "plugin:variant", a plugin, a variant or a package's name
npx bitakit shell use <name> --all       # every part the plugin or package fills
npx bitakit shell reset                  # back to the only candidate or the default
npx bitakit shell --part layout.auth     # the same for another replaceable part
```

- `shell use` writes `choose: { 'layout.app': '<name>' }` into `bitakit.config.ts` and generates
  the wiring again. A plugin's name alone means its variant `default` when it offers several.
- A package that is the only candidate of a part renders as soon as it is installed. With
  several candidates and no choice the default renders and Doctor asks for one; the app's own
  `src/layouts/app.tsx` wins over every plugin and package that is not chosen. A choice wins over
  the app's file: after writing the file, run `npx bitakit shell reset`.
- After installing a frame package, run `npx bitakit shell` and tell the user what renders. Use
  `--all` for a package that brings more than the app's frame (a set with a sign-in frame and
  screens).

## Replace a screen

```tsx
// src/plugins/brand/ui/slots/screen.not-found.tsx
'use client';
import { Button } from '@bitakit/ui/components';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@bitakit/shell/pages';

// Replaces Shell's not-found screen in every place it appears.
export default function NotFoundScreen() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Nothing here</EmptyTitle>
        <EmptyDescription>The page moved or never existed.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild>
          <a href="/">Go to the start page</a>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
```

The error screen receives `reset` when the framework can retry:

```tsx
// src/plugins/brand/ui/slots/screen.error.tsx
'use client';
import type { SlotProps } from '@bitakit/ui';
import { Button } from '@bitakit/ui/components';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@bitakit/shell/pages';

// Replaces Shell's error screen; reset retries when the framework offers it.
export default function ErrorScreen({ payload }: SlotProps<'screen.error'>) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>That did not work</EmptyTitle>
        <EmptyDescription>Try again in a moment.</EmptyDescription>
      </EmptyHeader>
      {payload.reset && (
        <EmptyContent>
          <Button onClick={payload.reset}>Try again</Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
```

- Screens render wherever Shell's page states render: the catch-all route for unknown paths,
  `src/app/(app)/error.tsx` and `src/app/not-found.tsx`.
- If a replacement throws, the default renders instead and the console names it.
- Never render raw error messages; they can leak server details.

## Make a part of your feature replaceable

Declare the part as a single slot and render it with your default:

```ts
// src/plugins/billing/slots/plan-card.ts
import { defineSlot } from '@bitakit/core';

// A replaceable part: one plugin may render the plan card instead of billing's default.
export default defineSlot({ accepts: 'component', policy: 'single' });
```

```tsx
// in src/plugins/billing/ui/pages/index.tsx
<PluginSlot name="billing.plan-card" fallback={<DefaultPlanCard />} />
```

Another plugin replaces it with `ui/slots/billing.plan-card.tsx`; the billing folder stays
unchanged. Add `payload` to the slot when the replacement needs data, and memoize the payload
object at the outlet.

## Who wins

1. `choose` in `bitakit.config.ts` (`'<plugin>'`, `'<plugin>:<variant>'` or `'<variant>'`).
2. The app's own file (`src/layouts/...`, `src/ui/slots/...`) beats plugins and packages.
3. The only remaining candidate.
4. Several candidates and no decision: the owner's default renders, the console reports the
   candidates once and `npx bitakit doctor` asks for a decision.

## Check it

1. `npm run typecheck`, `npx bitakit slots` (each part says which candidate renders) and
   `npx bitakit doctor` ("Replaceable parts are decided").
2. Open a page of the family (`/account/login`), an unknown path (`/nowhere`) for the
   not-found screen, and every page that uses header slots after replacing the frame.

## Explain it to the user

Name the part and the file: "the sign-in pages use the `auth` layout family; `src/layouts/
auth/split.tsx` replaces Shell's default, chosen in `bitakit.config.ts`." Say what still uses
the default and how to switch back: delete the file (or the `choose` entry) and Shell's
default returns.
