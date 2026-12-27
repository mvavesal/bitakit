# Create an app or a standalone plugin package

Use this for a new project. Extend an existing app with its installed CLI instead of
scaffolding another app around it.

## New application

Default to Next.js; use TanStack Start (experimental) when the user requests it.

```sh
npx @bitakit/create-app@latest <directory> --framework next --features <list|none> --yes
```

- `--features` is a comma-separated subset of `preferences`, `shell` and `quick-search`, or
  `none`. Without it the app gets `shell,quick-search` (a sidebar frame, Settings and search).
  Choose features from the user's requirements; add `--sample` for the working Todo sample.
- `--yes` skips interactive prompts. In an empty session folder, or one containing only `.git`
  and agent/editor files, use `.` as the directory. The generator preserves and merges those
  files so the app and its skill land in the folder the agent can see.
- Otherwise use a new directory. Continue from that app folder and read its `AGENTS.md` and
  `.agents/skills/bitakit-app-development/SKILL.md`. A session that started before the skill
  existed may need a restart to discover it automatically.
- Follow existing network/install authorization and environment approval controls. If a command
  is blocked, report the blocker; do not imitate the generator by hand.

For an existing starter, run `npx @bitakit/create-app@latest . --starter <publisher>/<slug>@<target> --compare-from <original-version> --json`. Use the original release, never guess from the app's package version. Review the conflict paths and new environment names. The report leaves files untouched, including local edits. Keep secrets local.

When the user names a starter from the BitaKit marketplace (a complete app, such as
`acme/storefront`), create that instead of scaffolding:

```sh
npx @bitakit/create-app@latest <directory> --starter <publisher>/<slug> --dry-run
npx @bitakit/create-app@latest <directory> --starter <publisher>/<slug>
```

`--dry-run` shows what it is and who published it. A community publisher's starter is created
outside a terminal only with `--yes`, because installing runs its code: tell the user the
publisher and pass it only for the starter they asked for. The app's `.env.example` becomes
`.env.local` with the example values; say which variables are still empty and let the user fill
in secrets themselves. `--starter` takes no `--framework`, `--features`, `--sample`,
`--template` or `--with`.

When the user names items of the BitaKit marketplace for a new app (an app layout, a sign-in
look, a feature), add them with the one option `--with`; there is no option per kind:

```sh
npx @bitakit/create-app@latest <directory> --with <publisher>/<slug>,<publisher>/<slug> --dry-run
npx @bitakit/create-app@latest <directory> --with <publisher>/<slug>,<publisher>/<slug> --yes
```

The ids are comma-separated (`...@<version>` for one version) and the option may be repeated.
For a signed-in Next.js app, combine `--preset saas` with `--with`. The preset includes Shell,
Better Auth, organizations, roles, data, server settings and jobs. Review `--dry-run` for each
publisher, selected part, listed skill, missing plugin and setup step, and for what the setup opens
and who may use it. After the install the generator publishes each item's operations, grants its
permissions to owner and admin (an admin only reads what has both `read` and `manage`) and adds the
files it brings, as `npx bitakit setup <package>` does in an existing app. Compare `src/roles.ts`
with the product's rules and ask when they are unclear. Inspect the installed screen contracts with
`npx bitakit slots --json`. Use `layout.auth` for the frame and `screen.sign-in` or
`screen.sign-up` for an individual form.

### Compose a product from a request

Start with the capabilities the user needs. For each one, search the marketplace, inspect
the actual listing and read its install steps. Use general build packages for a new SaaS
project. Follow each `needs.plugins` dependency until every plugin is either in the preset,
in the selected packages, or explicitly left for the host. Check the version range on the
listing. Prefer the installed provider when it fits. Ask for a decision if several providers
fit and the choice changes how the product works. Keep secret values outside the plan.

These examples preview the package selection. Replace the unversioned IDs with the reviewed
`publisher/slug@version` values to reproduce a plan. The preview prints setup tasks that
still need work after generation.

```sh
npm create @bitakit/app@latest email-studio -- --preset saas --with bitakit/property-inspector,bitakit/email-designer,bitakit/canvas,bitakit/webhooks --dry-run
npm create @bitakit/app@latest workflow-studio -- --preset saas --with bitakit/integrations,bitakit/workflows,bitakit/canvas,bitakit/webhooks --dry-run
npm create @bitakit/app@latest my-crm -- --starter bitakit/crm --dry-run
```

- For KnightCMS, use its project generator (`npm create knightcms@latest my-cms -- --kind fullstack`)
  and its own marketplace for workspace features. An in-app item has to be available in the host.
- For checkout, follow the payment provider's dependencies. For example, Stripe billing
  uses billing, which needs plans. A package for plans alone does not provide checkout.
- For a branded login, choose one `layout.auth`. Put individual screen contributions in the
  feature's `ui/slots/` folder. A `screen.forgot-password` override changes the recovery
  screen. A real sender and the provider's recovery configuration are still necessary.
- For edits, use the editor's skill and native commands. A Canvas snapshot identifies the
  foreground editor and the selected element. Its observed revision is local.

Once the preview matches the request, rerun the chosen creation command without `--dry-run`.
Check the installed package guides and what "Already set up" lists: published operations, roles,
routes, the secret service. Withdraw what the product does not want in `server.publish` and
`src/roles.ts`. Migrate the local app database with
`npx bitakit-data migrate`. Verify `npm run typecheck`, `npx bitakit doctor` and
`npm run build`, then test sign-in, a complete feature flow and isolation across two
organizations using local fixtures. Report any remaining provider setup explicitly.

### Installation behavior

The generator adds the packages to `package.json`, adds the feature an item is or needs,
sets the items up and chooses a layout or sign-in look in `bitakit.config.ts` after the install;
the first item named gets a part, and the output names `npx bitakit shell use <package>` for the
others. A
community publisher's item is created outside a terminal only with `--yes`: tell the user the
publisher and pass it only for items they asked for. Tell them the printed "Before it works"
steps. The agent skills the packages ship are copied into `.agents/skills/` and
`.claude/skills/` after the install; this session loads them only when it starts again. A
Starter goes to `--starter`; an Instant item installs from the Marketplace page of its
product's app. In an existing app, install an item with the commands its marketplace page
shows instead: `npm install <package>`, then `npx bitakit setup <package>`.

The generator installs with the package manager that started it; the `npx` form uses npm.
For pnpm, Yarn or Bun, start it with that tool and the same arguments, or pass
`--package-manager <npm|pnpm|yarn|bun>`. Keep that package manager for later installs; a
standalone plugin package always uses npm.

```sh
pnpm create @bitakit/app <directory> --framework next --features <list|none> --yes
yarn create @bitakit/app <directory> --framework next --features <list|none> --yes
bunx @bitakit/create-app@latest <directory> --framework next --features <list|none> --yes
```

For a learning app with the sample:

```sh
npx @bitakit/create-app@latest my-todos --framework next --sample --yes
```

The `todos` plugin owns the list; `activity` listens to `todos.changed` and fills `todos.footer`.
Run the app's dev script, open `/todos`, add a todo and confirm it appears in both the list and
the activity feed. The other recipes extend this sample, with prerequisites named in each one.

## Standalone plugin package

```sh
npx @bitakit/create-app@latest notes-plugin --plugin --framework next --yes
```

`--plugin theme` (one theme file and the playground) and `--plugin skill` (one agent skill, no
playground) start a package that ships only that, without the sample feature; the directory
comes before `--plugin`.

This creates a plugin with source under `src/`, its own `AGENTS.md` and Claude import, headless
tests and a playground app. Follow its generated package guide: add contributions with
`npx bitakit add action <name>` (no app plugin prefix), run `npm test`, `npm run typecheck`
and `npm run build`, and try it with `npm run dev`. Do not run `bitakit add plugin` inside
the package. App-specific paths in other recipes must be adapted to this package layout.

The package's `marketplace/` folder is its page on the BitaKit marketplace (icon, cover,
`screenshots/`, `videos/`, `README.md`, `listing.json` and the scene list `shots.json`). The
package carries a second skill for it, `bitakit-plugin-publishing`: load that skill when the user
wants the page, its pictures or texts, or a hand-in. In short: `npx bitakit marketplace shots`
takes the pictures at the standard sizes, `npx bitakit marketplace check` lists what the page
still lacks with the fix for each finding, and `npx bitakit publish --dry-run` shows the listing.
An existing package or app gets the same start with `npx bitakit marketplace init`. Run
`npx bitakit publish` without `--dry-run` only when the user asks: it uploads with their
publisher key, the one from `npx bitakit login` (the user confirms a code in their browser) or
`BITAKIT_MARKETPLACE_TOKEN` in CI. A key never goes into a project file.
