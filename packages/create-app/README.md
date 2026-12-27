# @bitakit/create-app

![BitaKit Create App. Start a new BitaKit app.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/create-app.webp)

Create a BitaKit app with **Next.js** or **TanStack Start** (experimental), or a standalone plugin package.

## 1. Create a minimal app

With a matching published package set:

```sh
npm create @bitakit/app@latest my-app -- --framework next --features none --yes
cd my-app
npm run dev
```

For unpublished source changes, use the [local package workflow](../../apps/docs/content/docs/local-development.mdx).
Open the printed address: BitaKit is already connected.

### With pnpm, Yarn or Bun

The generator installs with the package manager that started it, and the generated README
uses its commands:

```sh
pnpm create @bitakit/app my-app --framework next --features none --yes
yarn create @bitakit/app my-app --framework next --features none --yes
bunx @bitakit/create-app@latest my-app --framework next --features none --yes
```

`--package-manager <npm|pnpm|yarn|bun>` chooses one explicitly. A plugin package (`--plugin`)
is an npm workspace and always uses npm.

## 2. Add one page

Create `src/plugins/counter/ui/pages/index.tsx`:

```tsx
'use client';
import { PageHeader } from '@bitakit/ui/components';
export default function CounterPage() {
  return <PageHeader title="Counter" />;
}
```

Visit `/counter`. Then follow the [Counter lessons](../../apps/docs/content/docs/concepts/index.mdx)
to add a service, an Action, a slot and Settings one step at a time.

## 3. Choose extras later

Run `npx @bitakit/create-app my-app` for interactive choices. The flags below are reference;
the minimal app above needs no additional options.

## Options

| Option                       | What it does                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--framework next\|tanstack` | The framework. Default: `next`. TanStack Start is experimental.                                                                                                          |
| `--features <list>`          | Comma-separated `preferences`, `shell`, `quick-search`, or `none`. Default: `shell,quick-search`.                                                                        |
| `--sample` / `--no-sample`   | Add the Todo sample: `src/plugins/todos` and `src/plugins/activity`, which extends it. Asked interactively; off with `--yes`.                                            |
| `--preset <name>`            | Start from a preset, a ready set of plugins that comes with the generator: `saas`. See [Presets](#presets).                                                              |
| `--template <directory>`     | Start from a template: a folder with `bitakit.template.json` and the files it adds. See [Templates](#templates).                                                         |
| `--with <items>`             | Add items of the BitaKit marketplace to the app: comma-separated ids such as `acme/rail,acme/notes@1.2.0`; may be repeated. See [Marketplace items](#marketplace-items). |
| `--starter <id>`             | Start from a complete app of the BitaKit marketplace, such as `acme/storefront`. See [Starters](#starters).                                                              |
| `--marketplace <url>`        | Another marketplace for `--starter` and `--with`. Default: `BITAKIT_MARKETPLACE_URL`, else `marketplace.bitakit.app`.                                                    |
| `--plugin [sort]`            | Create a standalone plugin package instead of an app: a feature with a playground app, or with `theme` or `skill` one that ships only a theme or an agent skill.         |
| `--name <name>`              | With `--plugin`: the npm package name, such as `@acme/price-badge`. Default: the folder name.                                                                            |
| `--summary <text>`           | With `--plugin`: one sentence that says what a person can do with it: the package description and the marketplace summary.                                               |
| `--repository <url>`         | With `--plugin`: `repository` in `package.json`.                                                                                                                         |
| `--homepage <url>`           | With `--plugin`: `homepage` in `package.json`, the documentation link of the marketplace page.                                                                           |
| `-y, --yes`                  | Use the defaults without prompts.                                                                                                                                        |
| `--no-install`               | Write the files without installing dependencies.                                                                                                                         |
| `--package-manager <name>`   | `npm`, `pnpm`, `yarn` or `bun`. Default: the package manager that started the generator, else npm.                                                                       |
| `--dry-run`                  | Print the resolved plan without writing anything, including whether it uses an existing folder.                                                                          |

Features bring their prerequisites: Shell adds App Preferences, and Quick Search adds Shell. The generator never overwrites an existing project or file. If installing fails, the generated files stay for inspection and the command exits with an error.

## Create in the folder you already have open

```sh
npx @bitakit/create-app . --yes
```

A coding agent such as Codex or Claude Code opens a folder first. Pass `.` (or any existing folder) to create the app there, so its `AGENTS.md` and skill land in the folder the session works in. The folder may hold only `.git`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.DS_Store`, `Thumbs.db`, `.idea`, `.vscode`, `.agents`, `.claude`, `.codex`, `.cursor`, `AGENTS.md`, `CLAUDE.md`, `LICENSE` and `skills-lock.json`; anything else, such as a `package.json`, stops the command with a list of the unexpected entries. The package name comes from the folder name.

The project is generated in a temporary folder (next to it, or inside it when the parent folder is not writable) and then moved in without replacing your files: `AGENTS.md` gains the framework and BitaKit rules (each block once), `CLAUDE.md` gains the `@AGENTS.md` import (when one links to the other, that single file gets the rules), `.gitignore` gains the lines it lacks ahead of your own, so your patterns such as `!.env.example` still win, and agent folders are merged entry by entry. An existing `bitakit-app-development` skill folder is kept whole. Any other generated file you already have is left as yours, and the command names it. A running agent session may not list the new skill; start a new session in the folder.

## What you get

- The official framework project (`create-next-app` or the blank TanStack Start template), with your pages and routes as ordinary framework files.
- Build-time discovery (`withBitaKit` in `next.config.ts`, or the `bitakit()` Vite plugin) and `<BitaKitProvider>` from the generated `src/bitakit.gen.tsx` in the root layout: files in `src/plugins/<name>/` become plugins without a registry.
- A catch-all route that renders plugin pages, and the generated package stylesheet `src/bitakit.gen.css` imported once. `src/bitakit.gen.*` is ignored by Git.
- With Shell: the application layout, the theme script in the root layout, settings pages and `src/configs/shell.ts`. In Next.js, your home page is then `src/app/(app)/page.tsx`, and `src/app/(app)/error.tsx` and `src/app/not-found.tsx` render Shell's replaceable `screen.error` and `screen.not-found` (a plugin file such as `ui/slots/screen.not-found.tsx` replaces them).
- `README.md`, `AGENTS.md` and a `CLAUDE.md` that imports it, plus the `bitakit-app-development` skill in `.agents/skills/` for Codex and `.claude/skills/` for Claude Code. The generated `AGENTS.md` points assistants to the skill for version-aware project inspection, layout/slot selection and focused verification. The `bitakit` command (`@bitakit/cli`, with `@bitakit/discovery` for `bitakit.config.ts`) is a dev dependency. In an existing app, `npx @bitakit/cli init` writes the same guidance and skill. See the [skill README](../cli/skills/bitakit-app-development/README.md) for how to use it.

The minimal app starts with the selected UI features. Use the [SaaS preset](#presets) for sign-in, organizations, storage and jobs. Email delivery needs a configured provider.

## Marketplace items

`--with` adds items of the BitaKit marketplace to the app while it is created: an app layout, a
sign-in look, a feature. One option takes every kind, because what an item does follows from its
own listing.

```sh
npx @bitakit/create-app my-app --with bitakit/layout-01,bitakit/scheduler
```

- Name the items once, separated by commas; the option may also be repeated, and an item named
  twice counts once. `acme/rail@1.2.0` takes one version instead of the newest.
- The generator reads every item from the marketplace and checks it before anything is written,
  then shows each with its version, publisher, whether it is official, and its page. An unknown
  id stops the run. So do a Starter (use `--starter`) and an Instant item, which installs from
  the Marketplace page of its product's app.
- Each item's npm package goes into `package.json` at the version its listing names and is
  installed with the app's one install. A feature of the generator that an item is or needs is
  added to the app: an app layout needs the Shell, whatever `--features` says.
- An item that fills a replaceable part (the app's frame, the sign-in frame, screens) is chosen
  for it in `bitakit.config.ts`, the way `npx bitakit shell use` does it. With several items for
  one part all are installed, the first one named is chosen, and the closing message names the
  command that switches. With `--no-install` nothing is chosen yet; the message names the
  command to run after installing.
- What an item needs from the app is written after the install, the way `npx bitakit setup` does it:
  its operations are published in `bitakit.config.ts`, its permissions are granted to owner and
  admin in `src/roles.ts` (an admin only reads what has both `read` and `manage`), and the files it
  brings (a route, a service, a link in the navigation) are added. The closing message says what was
  written and what only you can do: keys, plans, choices. With `--no-install` it names the command.
- The agent skills a package ships are copied into `.agents/skills/` and `.claude/skills/`
  after the install, beside BitaKit's own, and the closing message names them. With
  `--no-install`, `npx bitakit init --update-agent-files` copies them after installing.
- Installing runs the packages' scripts on your computer. For an item of a community publisher
  the generator asks first; outside a terminal it stops until you pass `--yes`.
- The plan says before anything is created what the setup opens for each item: that the browser may
  call its operations, and who may use what it adds. It names the agent skills each listing
  advertises. Use `--dry-run` to review it with the missing plugins and the steps that stay yours.
  The generator repeats these steps after creation. Inspect the installed skills then, because a
  package already supplied by a preset or template keeps its existing dependency range.

`--with` works with the generator's own app and with `--template`. It cannot be combined with
`--starter` or `--plugin`; `--dry-run` shows the plan and writes nothing.

## Starters

A starter is a complete app from the BitaKit marketplace that you create with one command and
continue in your own code. Its page on the marketplace shows the command:

```sh
npx @bitakit/create-app my-shop --starter acme/storefront
```

1. The generator reads the item from the marketplace and shows what it is about to create: its
   title and version, the publisher and whether it is official, what it works with and its page.
   `acme/storefront@1.2.0` takes one version instead of the newest.
2. Installing an app runs its packages' scripts on your computer. For a community publisher's
   starter the generator asks first; outside a terminal it stops until you pass `--yes`.
3. It downloads the archive, checks it against the SHA-256 of the listing and against what a
   starter may hold (only files and folders inside the project, no environment file but
   `.env.example`, no `node_modules` or Git repository), and only then unpacks it.
4. It asks the app's own questions: each variable of its `.env.example`, with the comment above
   it as the question. The answers are written to `.env.local`, a file only you can read, and
   go nowhere else. Enter keeps the example; a setting you leave empty is named at the end.
5. It names the package after the folder, removes the lockfiles of other package managers,
   installs, and prints the starter's setup steps with the command that starts the app.

Nothing in a starter needs BitaKit. One that is a BitaKit app gets this release's `AGENTS.md`
rules, `CLAUDE.md` import and agent skill, so it never starts with old copies; any other stack is
left as it is. `--starter` cannot be combined with `--framework`, `--features`, `--sample`,
`--template`, `--with` or `--plugin`; `--dry-run` shows the plan and downloads nothing. To publish your own
app as a starter, run `npx bitakit publish --starter` in its folder (see
[`@bitakit/cli`](https://www.npmjs.com/package/@bitakit/cli)).

Compare a starter upgrade in your existing app. Name the release you started from. Pin the target after @ or omit it for the newest release.

```sh
npm create @bitakit/app@latest . -- --starter acme/storefront@1.2.0 --compare-from 1.1.0
```

The generator verifies both downloads in temporary folders. It compares only paths changed upstream. A pending change matches the base, an applied change matches the target, and a conflict needs review. Generated names and lockfiles may count as local edits. New environment variable names come from the example file. The report never includes local file contents. Add `--json` for agents. Merge changes manually and run the project's checks. This comparison never installs dependencies, executes either app or writes to your project.

## Presets

A preset is a ready set of plugins: one name instead of a list of installs and wiring. It comes
with the generator, so it always fits the release you create the app with.

```sh
npx @bitakit/create-app my-app --preset saas
cd my-app
npx bitakit-data migrate
npm run dev
```

| Preset | What the app has                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `saas` | Sign-in and accounts, organizations with roles and invitations, settings for each person and organization, the tables plugins bring themselves, and work that runs in the background. |

What `saas` sets up, all as ordinary files you own:

- **Sign-in** with Better Auth (`src/server/auth.ts`): email and password, two-step sign-in,
  organizations with teams. Accounts live in their own SQLite file, `.data/auth.db`; Better Auth
  creates its tables at the first start. The frame (`src/components/workspace.tsx`) sends anyone
  who is not signed in to the sign-in page, which shows in the Shell's sign-in frame.
  The preset keeps the integration's native browser navigation after authentication so the
  workspace reads a fresh session before it decides whether to redirect.
- **Who is calling** (`src/server/request-context.ts`): every server operation gets the verified
  person and, when they are an enabled member, their organization. `src/roles.ts` says what each
  role may do.
- **The app's database** (`src/server/services/database.ts`, `@bitakit/data`): each plugin's own
  tables from `server/models/*.zmodel`, in `.data/app.db`. `npx bitakit-data migrate` creates and
  updates them.
- **Settings** kept on the server (`@bitakit/server-settings`), per person and per organization.
- **Background work** that survives a restart (`@bitakit/jobs`).

In development nothing has to be filled in: the key that signs sessions is made once in `.data/`
and any local port is accepted. A deployed app sets `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`
(see `.env.example`) and does not start without them. `.data/` is ignored by Git. After changing
`src/server/auth.ts` restart the dev server.

A preset is a [template](#templates) that ships with the generator: `--features`, `--with` and
`--yes` work with it as they do with `--template`. It needs the Shell and Next.js, and it cannot
be combined with `--template`, `--starter` or `--plugin`. The Todo sample is added only with
`--sample`.

### Compose an Email Designer app

Preview the SaaS base with the editor, its property inspector, Canvas and outgoing webhooks.

```sh
npm create @bitakit/app@latest email-studio -- --preset saas --with bitakit/property-inspector,bitakit/email-designer,bitakit/canvas,bitakit/webhooks --dry-run
```

Remove `--dry-run` to create the app. The preset already supplies the Shell, Better Auth,
organizations, storage and jobs; the operations, the permissions, the link to the emails and the
secret box for the webhooks are set up too.

1. Run `npx bitakit-data migrate`, then `npm run dev`. Create an account and an organization, and open
   **Emails** in the sidebar.
2. Check `src/roles.ts`: owner and admin may read, edit, publish and send emails and manage
   webhooks. Give a role less or another role more there.
3. A live server needs `BITAKIT_SECRETS_KEY` for the webhooks, beside the preset's own values (see
   `.env.example`). Development makes its own key.
4. To change the sign-in frame, inspect `layout.auth`. To replace the two bodies independently,
   use `src/plugins/brand/ui/slots/screen.sign-in.tsx` and `screen.sign-up.tsx`.
   The Better Auth UI package guide shows how to reuse its configured form in either screen.

## Templates

A template is a starting point for a new app: plugin folders and other files, the packages they
need and the environment values they read.

```sh
npx @bitakit/create-app my-app --template ./my-template --yes
```

A template is a folder with a `bitakit.template.json`; every other file in it is copied into the
new app at the same path:

```json
{
  "name": "Notes starter",
  "description": "A notes feature with sign-in.",
  "frameworks": ["next"],
  "features": ["shell"],
  "dependencies": { "notes-client": "^1.0.0" },
  "env": { "NOTES_URL": "https://notes.example" },
  "ignore": [".data/"],
  "next": ["Fill in NOTES_URL in .env.local."]
}
```

| Key                               | Meaning                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `name`                            | Required. Shown in the plan.                                                                |
| `description`                     | What the template is for.                                                                   |
| `frameworks`                      | The frameworks it is made for; another `--framework` stops before anything is written.      |
| `features`                        | The features it needs, for example `shell`; a missing one stops before anything is written. |
| `dependencies`, `devDependencies` | Packages added to `package.json`. A package the app already has keeps its version.          |
| `env`                             | Names and example values written to `.env.example`.                                         |
| `ignore`                          | Lines added to `.gitignore`: paths the template's code writes while the app runs.           |
| `next`                            | Lines printed after "Next steps".                                                           |

- A template's file wins over the generator's starter file at the same path, for example the home
  page. Your own files in an existing folder still win over both.
- A template cannot contain `package.json`, `AGENTS.md` or `CLAUDE.md`: packages go through
  `dependencies`, rules into a plugin's own `AGENTS.md`.
- Unknown keys fail with their name. `--template` cannot be combined with `--plugin`, and the Todo
  sample is added only with `--sample`.

## Plugin packages

```sh
npx @bitakit/create-app my-plugin --plugin
npx @bitakit/create-app price-badge --plugin --name @acme/price-badge --summary "Show a price in the visitor's currency."
npx @bitakit/create-app ocean-theme --plugin theme
npx @bitakit/create-app billing-guide --plugin skill
```

`--plugin` alone starts a feature, the default described below. `--plugin theme` and
`--plugin skill` start a package that ships nothing else, named like the plugin ID, and its
marketplace page is a Theme's or a Skill's from the start:

- **theme**: `src/themes/<id>.json` (colors in pairs, light and dark; the format is in
  `@bitakit/shell`'s README) and the playground, where Settings → Themes offers it.
  `npm run shots` photographs that page with the theme chosen. No sample feature, no tests.
- **skill**: `src/skills/<id>/SKILL.md`, an agent skill in the open Agent Skills format, and no
  playground: a skill has no screen and its page needs no pictures. Apps that install the
  package copy the skill for their agents with `npx bitakit init --update-agent-files`; an app
  created with `--with` gets it at once.

`npm run build` checks the theme file or the skill. Add more with `npx bitakit add theme <id>`
or `npx bitakit add skill <name>`; a theme or skill package becomes a feature when it gets a
page.

A feature package has the same folders as a plugin inside an app (`src/services`, `src/actions`, `src/events.ts`, `src/ui/pages`), a headless test with `mountPlugin`, and a `playground/` app that discovers the plugin source with hot reload and shows the Inspector. `npm run dev` starts the playground, `npm test` runs the tests, `npm run typecheck` checks the types, and `npm run build` runs `bitakit build` to produce `dist/plugin.js`, the entry apps discover through `bitakit.plugin` in `package.json`. `--plugin` accepts `.` under the same rules as an app.

`--name` sets the npm name; a scoped name also sets `publishConfig.access` to `public`. The plugin ID comes from the name (`@acme/price-badge` gives `price-badge`); names that `bitakit add plugin` refuses (`settings`, `api`, `login`, `register`) are refused here too. `--summary` becomes the package description and the marketplace summary; a terminal asks for it once.

The package is ready for its page on the BitaKit marketplace:

- `marketplace/` holds the page: `README.md` (the page text as an outline to fill in), `listing.json`, `shots.json` (the scenes to photograph) and `screenshots/`. An icon and a cover are yours to add. `files` in `package.json` keeps the folder out of the npm package.
- The playground starts with three sample entries, so the first pictures are not of an empty page.
- `npm run shots` runs `bitakit marketplace shots`: it starts the playground and writes the pictures at the standard sizes, light and dark. Playwright is a dev dependency for it; a browser is installed once with `npx playwright install chromium`.
- `npm run page:check` runs `bitakit marketplace check`: it lists what the page still lacks and exits with 0 when the page is ready.
- `npx bitakit publish --dry-run` shows the listing and the same check and sends nothing. `npx bitakit publish` hands the version in as a draft.
- Coding agents get both skills (`bitakit-app-development` and `bitakit-plugin-publishing`) under `.agents/skills` and `.claude/skills`, an `AGENTS.md` for the package, and `.mcp.json` with the marketplace's MCP server so they can search the catalog before building. The server reads a publisher key from `BITAKIT_MARKETPLACE_TOKEN` when one is set; the file holds no key.

See [Make the marketplace page](https://mvavesal.github.io/bitakit/docs/cli#make-the-marketplace-page) for the commands.

## Contributing

Run `npm test --workspace @bitakit/create-app`. To try the generator against this repository's unpublished packages, pack them and pass the directory: `npm run pack -- <directory>` from the repository root, then `node packages/create-app/src/cli.mjs my-app --packages-dir <directory>`. `npm run verify:generated` generates every project shape from packed packages and checks install, types, build and a browser smoke test.
