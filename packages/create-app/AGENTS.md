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
  frameworks, features, dependencies, env, next) whose other files are copied into the app and win
  over the starter files; see the README's Templates section.
- `--yes` skips prompts. Use `.` as the directory when the folder holds only `.git` and agent
  files; existing agent files are kept and merged.
- `--plugin` creates a plugin package with a playground app; it always installs with npm. Its
  `marketplace/` folder holds the package's marketplace page for `npx bitakit publish` (see the
  package's own `AGENTS.md`); publish only when the user asks.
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
