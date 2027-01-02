# @bitakit/marketplace-format — guide for agents

> For agents building an app or a tool with this package (it ships in
> `node_modules/@bitakit/marketplace-format`). To change the package itself, follow the
> repository's own AGENTS.md instead.

The BitaKit marketplace format and its page standard as plain data and functions: no React, no
Node APIs, no network. A command line, a marketplace's server and its MCP server can import it
so they apply the same rules.

## Which door

- **Building a plugin package's page** (pictures, text, listing): import nothing. Run
  `npx bitakit marketplace init`, `npx bitakit marketplace shots` and
  `npx bitakit marketplace check`, and follow the skill `bitakit-plugin-publishing`
  (`npx bitakit marketplace init` installs it; its texts are this package's `skill/` folder).
- **In an app** (its Marketplace page, item cards): import the format from `@bitakit/marketplace`,
  which re-exports it beside the catalog check, the API client and the UI.
- **In a tool without an app** (a script, a server, an MCP server, a CI check): import this
  package.

| Import                                 | Holds                                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `@bitakit/marketplace-format`          | Everything                                                                                     |
| `@bitakit/marketplace-format/standard` | The page standard alone; it imports nothing, so a page can load it by itself                   |
| `@bitakit/marketplace-format/guide`    | `publishingSkillName`, `publishingSkillFiles`, `guideTopics`, `guideTopicNames`, `checksGuide` |

## The format

The records and their rules are the ones `@bitakit/marketplace` documents; read its `AGENTS.md`
for them: `listingSchema` (`bitakit.listing@1`), `pageSchema` (`bitakit.page@1`),
`productSchema`, `kindSchema`, the curation schemas, `installSteps`, `starterCheck`,
`packagePermissions`, `packageContains`, `jsonSchemas`.

- Listings and pages are strict: an unknown field is refused. Never add a field to make
  something fit.
- `permissions` and `contains` of a listing are read from the package's build records, never
  written by hand. A plugin listing's `contains` counts the replaceable parts it fills
  (`pluginParts`) and, as `themes` and `skills`, the themes and agent skills it ships
  (`pluginContents` lists all three); `packageContains(slotRecord, providesRecord?)` reads them
  from `dist/plugin.slots.json` and `dist/plugin.provides.json`. `isPluginPart(id)` tells a part
  from `themes` and `skills`. Alongside `contains`, the helper returns optional `skills` with names
  and descriptions for the listing. Only accept those from the verified package.
  `installSteps` adds `setupCommand` (`npx @bitakit/cli@latest setup <name>`, which writes the
  package's operations, permissions and files into the app; the newest CLI, because the app's own
  may be older than `setup`; none for a look, a theme or skills that add no permission) and
  `copySkillsCommand` for a package with skills. Instant steps include prerequisite plugins, host
  availability and setup.
- `skillNameSchema`, `skillFrontmatterSchema` and `skillLimits`: an agent skill's `SKILL.md`
  frontmatter in the Agent Skills format (`name` as lowercase words joined by `-`, at most 64
  characters, and a `description`). `reservedSkillNames` are the names of BitaKit's own skills,
  which no package takes.

## The page standard (version 1)

`pageStandardVersion` is 1. Import the values; never copy a number into your own code or text.

- `pictureSizes`: `phone` 390 × 844, `tablet` 820 × 1180, `laptop` 1440 × 900 (each written at
  scale 2) and `large` 1920 × 1080 (scale 1). `pictureSizeNames` lists them. A file at scale 1
  of a size is valid too.
- `shotIds`: every size in light and dark (`laptop`, `laptop-dark`, …); `shotOf(id)` answers
  `{ size, dark }`.
- `itemSorts`: `feature`, `app-layout`, `sign-in`, `error-pages`, `theme`, `skill`, `headless`,
  `starter`. `itemSortOf({ starter, fills, pages, themes, skills })` reads the sort from what a
  package ships (`fills` are the slot names its components go into, `themes` and `skills` the
  numbers of themes and agent skills it ships). A package without pages and parts that ships
  themes is a `theme`, one that ships only agent skills a `skill` (no pictures required); a
  feature or a frame that also ships one keeps its sort. The sort is never typed.
- `pictureSets[sort]`: the label, the standard shots of each scene by position and what the
  check `requires` (pictures, a phone picture, a dark one). `standardShots(sort, position)`
  answers one scene's shots; the last entry repeats.
- `pictureLimits`: at most 10 pictures on a page, 2 MB a file. `coverStandard`: 1280 × 640 at
  scale 2 (2:1). `wordLimits`: title up to 30 characters, summary 40 to 120, page text 800 to
  6000, up to 6 setup steps.
- File names: `pictureFileName({ index, scene, size, dark })` writes
  `NN-<scene>-<size>[-dark].png`; `parsePictureName(file)` reads one (undefined for any other
  name; `-wide` reads as `laptop`); `pictureShape({ width, height }, { fullPage })` answers the
  size and scale of a file's pixels, or undefined.

## The scene list

`shotsFileSchema` is `marketplace/shots.json`: `{ scenes: [{ name, path, caption?, steps?,
shots?, fullPage?, keepToasts? }] }`. It is strict, and a scene name is listed once.

- A step is one of `click`, `fill` (with `value`), `press` (a key, or a target with `key`) and
  `waitFor`. A target is exactly one of `role` (with an optional `name`), `text`, `label`,
  `testId`; `exact` matches the whole name or text.
- `planShots(file, { sort, scale? })` answers `{ shots, problems }`: one entry per picture with
  its `index`, `file` (`screenshots/NN-…`), `scene`, `path`, `steps`, `size`, `dark`, `viewport`,
  `scale`, `fullPage`, `keepToasts`. A scene without `shots` gets the standard set of its
  position. `problems` names what the standard refuses; the plan still lists every picture.
- `shotsSkeleton({ pluginId, pages, settings, settingsPath, themes })` is a first scene list:
  the main page as `overview` and, with settings, the settings page. For a `theme` item, pass
  `themes` (the provides record's): one scene per theme at Shell's Settings → Themes
  (`themeSettingsPath`) whose steps choose it by name (`themeSteps(name)`).
- The package plans; it takes no pictures. Use `npx bitakit marketplace shots` for that.

## What a package offers

`providesSchema` is the build record `dist/plugin.provides.json` (version 1): pages, Actions,
services, settings (and `settingsPath`, the settings page's own URL segment when one is set),
configs, slots defined and filled, events, server operations, themes (`{ id, name }` of each
`themes/<id>.json`) and agent skills (`{ name, description }` of each `skills/<name>/SKILL.md`). Actions and operations flagged
`internal` are left out, and `unresolved` names the source files the build could not read as
literals. It is lenient
on purpose: a newer build may add fields an older reader ignores.

- `packageProvides(json)` answers `{ provides }` or `{ error }`; it never throws.
- `whatYouGetTable(record)` and `configurationTable(record)` are the Markdown tables of a page
  text; undefined when there is nothing to list.
- `fillGeneratedBlocks(text, record)` replaces what stands between the markers of
  `generatedBlocks` (`<!-- BEGIN:bitakit-provides -->` … `<!-- END:bitakit-provides -->`, and the
  same with `bitakit-configuration`) and answers `{ text, changed }`. Text outside the markers is
  never touched; a text without a pair of markers keeps that part.

## The page check

`checkItemPage(input)` answers `{ standard, sort, ready, findings }`.

- Input: `listing` (as it would be handed in) and `sort` are required. Optional: `files` (pixel
  sizes and bytes by the listing's path), `text` (`{ content, packageReadme? }`), `package`
  (`{ name, plugin, agentsGuide, keywords, repository }`; leave `agentsGuide` out when it is not
  known), `onNpm`, `issues` (problems another reader found), `unresolved` (the provides record's
  source files that are not written as literals; the finding `tables-not-refreshed`) and
  `pending`.
- A required section with a heading and no words of its own counts as missing. A page text may
  show the cover and the listing's pictures, not the icon; reference-style pictures count too.
- `pending` names fields a hand-in fills later, so they are no error yet: `id` before the first
  hand-in, `integrity` while the version is not on npm, `artifact` for a starter.
- A finding is `{ name, level, message, fix, files? }`. `ready` is true when no `error` and no
  `standard` finding is left; `tip` and `note` never stand in the way.
- It reads data, never files or the network, and judges only what it is given: no `files`
  entry, no size finding; no `text`, no text finding.
- `findingCatalog` is every finding with its `level`, `about` and `fix`. The names are stable:
  tools and people fix by name. Show `message` and `fix` as they are; do not rewrite them.
- `pageSections` is the page outline (id, title, whether every page has it); `readPageText`
  reads a Markdown text into its sections, pictures, raw HTML and code; `sectionsFor(item)`
  answers the sections a page of an item should have.
- A draft is accepted whatever the check says. Do not turn findings of the level `standard`
  into a refusal unless the product asks for that.

## Outlines and the guide

- `pageOutline({ title, picture?, caption?, setup?, settings?, permissions? })` is the skeleton
  of `marketplace/README.md`, with notes as HTML comments and the generated blocks.
  `howToOutline(task)` is the skeleton of a how-to guide. `listingSkeleton({ title, summary? })`
  is the first `marketplace/listing.json`: only what a person writes.
- `publishingSkillFiles` are the files of the skill `bitakit-plugin-publishing` as
  `[path, content]` pairs: `SKILL.md` and its `references/`. `references/checks.md` is made from
  `findingCatalog` (`checksGuide()`), so it cannot name a finding the check does not have.
- `guideTopics` is the same guide by topic (`overview` and one topic per reference), each
  `{ title, text }` without frontmatter; `guideTopicNames` lists them, `overview` first. Use it
  where there is no skill folder, such as an MCP server's guide tool.
- Serve the texts as they are. To change one, change the file in `skill/` of this package's
  source; an installed copy and every server then follow with the next release.

## Rules

- One home for the rules: sizes, limits, finding names and section titles come from here. A tool
  that needs another rule proposes it for this package; it does not keep its own.
- The package holds no secrets and makes no requests. Publisher keys, uploads and npm are the
  caller's part (`@bitakit/cli`).
- Zod schemas are exported as values: use `safeParse` and report `issues`; do not re-validate
  the same record with rules of your own.

## Extension authoring

Optional `extensions` in the build record and listing describe integration kinds by
provider, runtime, file count and optional generator command and description.
`packageContains` projects these fields from the package. Exclude source and callbacks.
A host must never treat listing text as runnable code.
