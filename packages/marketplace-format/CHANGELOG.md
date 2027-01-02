# @bitakit/marketplace-format

## 0.3.7

### Patch Changes

- 1f60dad: The install steps set a package up with `npx @bitakit/cli@latest setup <name>`, so they also work in an app whose own CLI is older than the `setup` command. The app's CLI stays as it is.

## 0.3.6

### Patch Changes

- 5fa1e3e: The app skill sends every package search to the marketplace and lists all catalog tools, as the marketplace package's guide now does. The publishing guide says which publisher must be chosen before a terminal sign-in is confirmed, and how a page draft is submitted and shown.

## 0.3.5

### Patch Changes

- 768b5bf: The install steps of a package name `npx bitakit setup <package>` after the npm command (`setupCommand`), and ask who may use it instead of asking to write the permissions by hand.

## 0.3.4

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.

## 0.3.3

### Patch Changes

- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.

## 0.3.2

### Patch Changes

- 4ad2c4f: The page check names relative links that point at files the listing does not have (`text-link-relative`): a marketplace shows them as plain text. The skill's page-text guide says to link to the handbook or GitHub instead.

## 0.3.1

### Patch Changes

- 7610f8d: `create-app <directory> --plugin theme` and `--plugin skill` start a plugin package that ships only a theme (`src/themes/<id>.json`, with the playground that offers it under Settings → Themes) or only an agent skill (`src/skills/<id>/SKILL.md`, without a playground), named like the plugin ID and without the sample feature, so its marketplace page is a Theme's or a Skill's from the start. `--plugin` alone still starts a feature package, and the first question of an interactive run offers all three. `@bitakit/cli` exports `themeFile` and `skillFile`, the starter files of `bitakit add theme` and `bitakit add skill`; the publishing skill names the two starts.
- ed0f617: New package `@bitakit/marketplace-format`: the marketplace format without React (listings, item pages, product profiles, kinds, curation, the starter rules, the install steps), the page standard (`pictureSizes`, `pictureSets`, `wordLimits`, picture file names), the scene list of `marketplace/shots.json` (`shotsFileSchema`, `planShots`), the record of what a package provides (`providesSchema`, the generated "What you get" and "Configuration" tables), the page check (`checkItemPage`, `findingCatalog`), the page and how-to outlines, and the publishing guide as texts (`publishingSkillFiles`, `guideTopics`).
- c84d957: New page sort `skill` (label "Skill"): a package that ships agent skills and has no page, fills no replaceable part and ships no theme (`itemSortOf({ skills })`); a feature that also ships a skill stays `feature`. It requires no pictures, like `headless`. The provides record lists `skills` (`{ name, description }`) and "What you get" names them; a plugin listing's `contains` counts `skills`, and the install steps add `npx bitakit init --update-agent-files` (`copySkillsCommand`). `skillNameSchema`, `skillFrontmatterSchema`, `skillLimits` and `reservedSkillNames` describe a skill's frontmatter. The publishing skill describes the sort.
- 808a60e: New page sort `theme` (label "Theme"): a package that ships themes and has no page and fills no replaceable part (`itemSortOf({ themes })`); a feature or a frame that also ships a theme keeps its sort. Its pictures are the main scene on `laptop`, `laptop-dark`, `phone` and `phone-dark`, every further scene on `laptop`. The provides record lists `themes` (`{ id, name }`), and "What you get" names them. A plugin listing's `contains` also counts `themes` (`pluginContents`; `packageContains(slotRecord, providesRecord)` reads it), the install steps tell people to choose a theme under Settings → Themes, and `shotsSkeleton({ themes })` starts one scene per theme with the steps that choose it (`themeSteps`, `themeSettingsPath`). The publishing skill describes the sort.
