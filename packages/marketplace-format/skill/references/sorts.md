# Sorts of item: what each one needs

The page standard tells eight sorts of item apart, because a layout is shown differently from a
service. The sort is read from what the package ships; you never type it.
`npx bitakit marketplace check --json` and `npx bitakit marketplace shots --json` answer it as
`sort`.

## How the sort is read

The first line that fits decides:

| Sort          | Name on the page     | The package                                                                                            |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| `starter`     | Starter              | Is an app, handed in as a starter                                                                      |
| `app-layout`  | App layout           | Fills the app's frame, `layout.app`                                                                    |
| `sign-in`     | Sign-in look         | Fills the sign-in frame `layout.auth` or a sign-in screen such as `screen.sign-in` or `screen.sign-up` |
| `error-pages` | Error pages          | Fills the error frame `layout.error` or one of `screen.not-found`, `screen.error`, `screen.forbidden`  |
| `feature`     | Feature with pages   | Has a page of its own or a settings page                                                               |
| `theme`       | Theme                | Has no page and ships a theme in `themes/<id>.json`                                                    |
| `skill`       | Skill                | Has no page and no theme, and ships an agent skill in `skills/<name>/SKILL.md`                         |
| `headless`    | No screen of its own | Has no page: a service, an adapter, server operations                                                  |

A sort that looks wrong means the package ships something else than you think: a `feature`
without a page file is `headless`, and a package that ships a theme or a skill beside a page
stays a `feature` (its "What you get" table names them). Fix the package, not the page.

## Feature with pages (`feature`)

- **Pictures**: the main scene on `laptop`, `laptop-dark`, `tablet` and `phone`; each further
  scene (the settings page, a dialog, a second page) on `laptop`.
- **Scenes**: the main scene is the page with data in it, not an empty state. Add one scene per
  thing the summary promises.
- **Text**: "How to use it" walks through the feature as a person uses it. Add "Configuration"
  when it has settings and "Extend it" when it offers slots, events or Actions to other plugins.

## App layout (`app-layout`)

- **Pictures**: `laptop`, `laptop-dark`, `tablet`, `phone` of a page that shows the whole frame:
  navigation, header and content with sample data. Further scenes on `laptop`: a collapsed
  sidebar, an open menu.
- **Text**: say what the frame has (navigation, header, account menu, what moves on a phone) and
  which slots it renders, in "Extend it". The install steps name the command that chooses a
  layout in an app (`npx bitakit shell use <package>`); do not repeat it.
- **Good to know**: what it keeps from the default frame and what it replaces.

## Sign-in look (`sign-in`)

- **Pictures**: the sign-in screen on `laptop`, `laptop-dark` and `phone`; further screens (sign
  up, forgot password) on `laptop`.
- **Sample data**: made-up names and mail addresses in the fields, never a real account.
- **Text**: which screens it fills and what it needs for them (a sign-in package, a logo, a
  picture), in "Set it up" when a person has to do something.

## Error pages (`error-pages`)

- **Pictures**: one screen per scene, in this order: not found on `laptop`, error on
  `laptop-dark`, forbidden on `phone`. A scene's `path` is an address that shows the screen, for
  example a page that does not exist for not found.
- **Text**: which screens it fills and what each offers the person who lands there (a way back, a
  search, a contact).

## Theme (`theme`)

A theme package ships one or more theme files in `src/themes/<id>.json` (start one with
`npx bitakit add theme <id>`); `npx bitakit build` copies them to `dist/themes/`. An app with
`@bitakit/shell` that installs the package offers them under Settings → Themes beside its own;
nothing chooses one for the app.

- **Pictures**: the playground with the theme chosen, on `laptop`, `laptop-dark`, `phone` and
  `phone-dark`; a further theme of the package on `laptop`. `npx bitakit marketplace init` writes
  one scene per theme at `/settings/theme` whose steps choose the theme by its name, so the whole
  page, the frame and the live preview show it. Keep the steps when you rename a theme: they
  click its `name`.
- **Start**: the generator with `--plugin theme` after the directory writes one theme file and a
  playground without a sample feature, so the page is a `theme` from the start. A package made
  with plain `--plugin` starts with a sample page and service; while a page is there it is a
  `feature`: delete the sample's files (and the sample data in `playground/src/setup.ts`).
- **Text**: say what the theme changes (colors, corners, fonts) in light and in dark, and in
  "How to use it" that people choose it under Settings → Themes. "What you get" lists the themes
  by name.

## Skill (`skill`)

A skill package ships one or more agent skills for coding agents in
`src/skills/<name>/SKILL.md`, each with the reference files it links (start one with
`npx bitakit add skill <name>`). The frontmatter's `name` matches the folder and `description`
says when an agent should use it. `npx bitakit build` copies them to `dist/skills/`; in an app
that installs the package, `npx bitakit init --update-agent-files` copies each skill into
`.agents/skills/<name>/` and `.claude/skills/<name>/` and keeps a copy someone edited.

- **Pictures**: none are required, because a skill has no screen; the cover and the icon carry
  the card. `npx bitakit marketplace init` writes an empty scene list. A picture is welcome where
  it shows the result: a scene on `laptop` of a playground page made with the skill's help.
- **Start**: the generator with `--plugin skill` after the directory writes one skill and no
  playground or sample feature, so the page is a `skill` from the start. A package made with
  plain `--plugin` starts with a sample page and service; while a page is there it is a
  `feature`: delete the sample's files.
- **Text**: say which tasks the skill helps an agent with and which agents read it. "How to use
  it" names the install and the copy command. "What you get" lists the skills by name.

## No screen of its own (`headless`)

- **Pictures**: none are required; the cover and the icon carry the card. One picture of where
  its effect shows is welcome: a scene on `laptop` of a playground page that uses it.
- **Text**: "What you get" is the heart of the page: the services, events and server operations.
  "How to use it" shows the two to five steps a developer takes, with the code that calls it.
  "Set it up" names every environment variable and outside account, and the listing's
  `needs.setup` lists them as steps.
- **Permissions**: when its server operations check or add permissions, say why, one line per
  resource.

## Starter (`starter`)

A starter is a complete app, handed in from the app's own folder with
`npx bitakit publish --starter`; it is not an npm package.

- **Pictures**: the home screen on `laptop`, `laptop-dark` and `phone`; two more screens on
  `laptop`. `npx bitakit marketplace shots` starts the app itself when no `--url` is given.
- **Text**: what the app does out of the box, which plugins it is made of, and in "Set it up"
  the accounts and environment variables it asks for.
- **Before the hand-in**: `npx bitakit publish --starter --dry-run` lists every file that would
  be packed. Read that list with the user; the `@bitakit/cli` guide
  (`node_modules/@bitakit/cli/AGENTS.md`) has the rules for starters.
