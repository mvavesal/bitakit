# @bitakit/create-app — guide for agents

> For agents building an app with this package. To change the package itself, follow the
> repository's own AGENTS.md instead.

Creates a BitaKit app (Next.js by default, TanStack Start experimental) or a standalone plugin
package, and installs the agent files: `AGENTS.md`, `CLAUDE.md` and the
`bitakit-app-development` skill.

## Create

```sh
npx @bitakit/create-app@latest <directory> --framework next --features <list|none> --yes
```

- `--features`: comma-separated `preferences` (Settings), `shell` (frame) and `quick-search`, or
  `none`; without it the app gets `shell,quick-search`. Add `--sample` for the Todo sample.
  `--template <directory>` starts from a template: a folder with `bitakit.template.json` (name,
  frameworks, features, dependencies, env, ignore, next) whose other files are copied into the app and win
  over the starter files; see the README's Templates section.
- `--preset <name>` starts from a preset: a template that ships with the generator in
  `presets/<name>/` (same manifest, same rules). `saas` is sign-in (Better Auth, accounts in
  `.data/auth.db`), organizations, roles, the request context, the app's database
  (`@bitakit/data`), server-kept settings and jobs. It cannot be combined with `--template`,
  `--starter` or `--plugin`. The repository's test app `apps/data-preview` uses the preset's
  files unchanged (`scripts/check-preset.mjs`): change both sides together. The preset names the
  current line of `@bitakit/better-auth` and `@bitakit/better-auth-ui`; the test app cannot
  (npm drops a workspace package that a registry package names as an optional peer, here
  `@bitakit/organizations` and `@bitakit/email`), so a change to the preset is also proven in a
  freshly generated app. Preserve the integration's native navigation after authentication.
  A client-side router override can return to the workspace before the session refresh finishes.
  Exercise sign-up and sign-in against a production build. Use `node scripts/pack-packages.mjs <dir>`, `npm pack` the two sign-in
  packages into `<dir>`, then `create-app --preset saas --packages-dir <dir>`.
- Compare an existing project with `--starter <publisher>/<slug>@<target> --compare-from <base> --json`. Supply the actual base version. Check conflicts and new environment names before any manual migration. This mode never changes a project or runs starter code.
- `--starter <publisher>/<slug>` (or `...@<version>`) starts from a complete app of the BitaKit
  marketplace instead: the generator shows what it is and who published it, downloads the
  archive, checks its SHA-256 and what it holds, unpacks it, names the package after the folder,
  writes `.env.local` from the app's `.env.example` and installs. It cannot be combined with
  `--framework`, `--features`, `--sample`, `--template`, `--with` or `--plugin`. Outside a terminal a
  community publisher's starter is created only with `--yes`, because installing runs its code:
  pass it only when the user asked for that starter, and tell them who published it. Nothing is
  asked there, so `.env.local` holds the example values: tell the user which variables are still
  empty and never type their secrets into a command. `--marketplace <url>` names another
  marketplace; `--dry-run` shows the plan.
- `--with <items>` adds items of the BitaKit marketplace to the new app: comma-separated
  `<publisher>/<slug>` ids (or `...@<version>`); the option may be repeated. It is the one option
  for every kind of item (an app layout, a sign-in look, a feature): there is no option per
  kind. The generator reads and checks every item before it writes anything, adds each npm
  package to `package.json` at the version its listing names, adds the feature an item is or
  needs (a layout needs `shell`) and, after the install, chooses an item for the replaceable
  parts it fills (`choose` in `bitakit.config.ts`). The first item named gets a part; for the
  others the output names `npx bitakit shell use <package>`. It refuses a Starter (use
  `--starter`), an Instant item of a product's app, and `--starter` or `--plugin` beside it; it
  works with `--template`. A community publisher's item is created outside a terminal only with
  `--yes`, as for a starter: pass it only for items the user asked for and name the publisher.
  After the install it also writes what the packages need from the app, as `npx bitakit setup`
  does: their operations in `server.publish`, their permissions for owner and admin in
  `src/roles.ts`, and the files they bring. "Already set up" lists it; review the roles against
  the product's rules. Tell the user the printed "Before it works" steps: only a person can do
  them. The agent skills the packages ship are in `.agents/skills/` and `.claude/skills/` (a
  running agent session loads them only when it starts again). With `--no-install`, run the
  printed `npx bitakit setup` and `shell use` commands and
  `npx bitakit init --update-agent-files` after installing. Combine `--preset saas` with
  `--with` to add features to the signed-in base. Check `--dry-run` for included packages, what
  the setup opens for each item and who may use it, listed skills, missing plugins and the steps
  left to a person.
- `--yes` skips prompts. Use `.` as the directory when the folder holds only `.git` and agent
  files; existing agent files are kept and merged.
- `--plugin` creates a plugin package with a playground app; it always installs with npm.
  `--plugin theme` ships only `src/themes/<id>.json` (with the playground) and `--plugin skill`
  only `src/skills/<id>/SKILL.md` (no playground); both are named like the plugin ID and have no
  sample feature or tests. Put the directory first (`create-app <dir> --plugin theme`). Pass
  `--name <npm name>` (such as `@acme/price-badge`; the plugin ID comes from it) and
  `--summary "<one sentence>"`, which becomes the package description and the marketplace
  summary; `--repository <url>` and `--homepage <url>` fill those `package.json` fields. These
  four options need `--plugin`. Plugin names `settings`, `api`, `login` and `register` are
  refused.
- A plugin package starts its marketplace page: `marketplace/README.md` (an outline),
  `listing.json`, `shots.json` and `screenshots/`, the scripts `shots` and `page:check`
  (`bitakit marketplace shots` and `check`), Playwright as a dev dependency, sample entries in
  the playground, both skills (`bitakit-app-development`, `bitakit-plugin-publishing`) and
  `.mcp.json` with the marketplace's MCP server (no key in the file). Follow the
  `bitakit-plugin-publishing` skill there. `npm publish`, `bitakit login` and a real
  `bitakit publish` are steps for the user: stop at a page that `bitakit marketplace check`
  calls ready and `npx bitakit publish --dry-run`.
- The app installs with the package manager that started the generator:
  `pnpm create @bitakit/app <directory> ...`, `yarn create @bitakit/app ...`,
  `bunx @bitakit/create-app@latest ...`, or `--package-manager <npm|pnpm|yarn|bun>`. Keep using
  that package manager in the app.

## What an app gets

The generated provider and catch-all route, `src/configs/` for package options, Settings and
Shell routes (with those features), Next.js `error.tsx` and `not-found.tsx` that render Shell's
replaceable screens, and `npm run typecheck`. Feature code goes into `src/plugins/<id>/`; the
skill explains the rest.

## Rules

- Scaffolding needs network access; if a sandbox blocks it, ask instead of writing generated
  files by hand.
- Suggest `git init` and a first commit after creating an app.

Generated apps require Core 0.2.8 and Discovery 0.2.5 or newer within the 0.2 line for the
provenance API. Local packed-package verification supplies these APIs before publication.

## Extension authoring

Generated plugin packages use CLI 0.3.18 or later. Try `npx bitakit add --list`,
then `npx bitakit test`. Marketplace app starters that use the data package show the
migration reminder after environment setup. Generation never runs a database migration.
