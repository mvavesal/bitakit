---
name: bitakit-plugin-publishing
description: Build a BitaKit plugin package for the marketplace and bring its item page to the page standard (pictures at the standard sizes, cover, icon, page text, listing, the page check), then prepare the hand-in. Use when asked to build a plugin for the BitaKit marketplace, to make or improve an item's page, pictures or texts, or to publish, hand in or update an item. The feature's own code follows bitakit-app-development.
---

# Publish a BitaKit plugin on the marketplace

An item on the BitaKit marketplace is a plugin package on npm plus its page. The page is the
package's `marketplace/` folder: pictures, a cover, an icon, a text and a few listing fields.
One written page standard says what a good page shows; `npx bitakit marketplace check` measures
the page against it and names what is missing.

Your job: build the feature, bring the page to the standard with the commands below, and stop
with a "ready" report. A person does the npm release, signs in to the marketplace and says when
to submit.

A plugin made for a host product (a product with its own plugin rules and its own way to publish)
follows that product's guide instead.

## Stop rules

Unless the user says so in this conversation:

- **Never run `npm publish`.**
- **Never run `npx bitakit login`.** It needs a person at the browser.
- **Never run `npx bitakit publish --submit`.** Plain `npx bitakit publish` uploads a draft with
  the user's publisher key: run it only when the user asks. `--dry-run` sends nothing and is
  always fine.
- **Never put a publisher key into a file or a command line.** A key lives in the environment
  variable `BITAKIT_MARKETPLACE_TOKEN` or in the store `bitakit login` keeps; never open, print or
  copy either.

Your work ends with the ready report of
[references/human-steps.md](references/human-steps.md): the check's answer, the pictures, and
the exact commands for the person.

## The path

```sh
npm create @bitakit/app@latest price-badge -- --plugin   # package, playground, tests, the page
#   ... -- --plugin theme   or   -- --plugin skill   # a package that ships only a theme or a skill
npx bitakit marketplace init         # the same start of the page, in a package that exists
# build the feature (skill bitakit-app-development); npm test; npx bitakit doctor
npx bitakit marketplace shots --sheet   # pictures at the standard sizes, light and dark
# by hand: marketplace/cover.png (2:1, at least 1280 × 640) and a square marketplace/icon.svg
npx bitakit marketplace check        # findings by name; exit 0 when the page is ready
npx bitakit publish --dry-run        # the listing, the files, the same check; nothing is sent
# --- stop here: the ready report. A person: npm release, sign-in, the word to submit ---
npx bitakit publish                  # a private draft and its preview link
npx bitakit publish --submit         # hand the draft in for review
npx bitakit marketplace status       # what the reviewer said
```

A new package starts with its page: `marketplace/listing.json`, `marketplace/README.md` (the
page outline), `marketplace/shots.json` (the scene list), this skill and the marketplace's MCP
server in `.mcp.json`. Give the generator `--summary "<one sentence>"` and the listing starts
with it. `npx bitakit marketplace init` writes the same into a package that exists already; it
never replaces a file, so it is safe where a page exists. Both add the scripts `npm run shots`
and `npm run page:check`, short names for the pictures command and the check.

No command makes the cover or the icon: make both by hand
([references/pictures.md](references/pictures.md#cover-and-icon)).

## The steps

1. **Search first.** Ask the marketplace's MCP server (`catalog_search`, the need in words)
   whether an item does this already; build only what is missing
   ([references/mcp.md](references/mcp.md)).
2. **Start the package and build the feature.** Create the package, or run
   `npx bitakit marketplace init` in an existing one. Build the feature with the skill
   `bitakit-app-development`; run `npm test` and `npx bitakit doctor`.
3. **Pictures.** Put sample data into the playground, list the scenes in `marketplace/shots.json`,
   run `npx bitakit marketplace shots --sheet` and look at the overview picture
   ([references/pictures.md](references/pictures.md)).
4. **Cover and icon**, by hand: `marketplace/cover.png` and `marketplace/icon.svg`.
5. **Texts.** Write `marketplace/README.md` from the page outline and set the listing fields a
   person writes; the tables of what the package offers are generated
   ([references/page-text.md](references/page-text.md),
   [references/listing.md](references/listing.md)).
6. **Check.** Run `npx bitakit marketplace check`, fix every finding by its name and repeat until
   it answers ready ([references/checks.md](references/checks.md)). Then
   `npx bitakit publish --dry-run` to see the listing as it would be handed in.
7. **Stop and report.** Say what is ready and list the steps only a person does
   ([references/human-steps.md](references/human-steps.md)).
8. **After the hand-in**, when the user asks: the status, a rejection's note, a new version, the
   page as the website shows it ([references/updating.md](references/updating.md)).

## Pick the reference

| You need                                                                               | Read                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Picture sizes, the set per sort, `shots.json`, the cover and the icon                  | [references/pictures.md](references/pictures.md)       |
| The page text's outline, rules, examples, the generated tables                         | [references/page-text.md](references/page-text.md)     |
| The fields of `marketplace/listing.json` and what is read for you                      | [references/listing.md](references/listing.md)         |
| A finding of the check and its fix                                                     | [references/checks.md](references/checks.md)           |
| What a layout, a sign-in look, error pages, a theme, a skill, a headless package needs | [references/sorts.md](references/sorts.md)             |
| What only a person does, and the ready report                                          | [references/human-steps.md](references/human-steps.md) |
| Publishing from a CI job                                                               | [references/ci.md](references/ci.md)                   |
| The status after a hand-in, a rejection, a new version, a changed page                 | [references/updating.md](references/updating.md)       |
| The marketplace's MCP server: finding items, reading what you handed in                | [references/mcp.md](references/mcp.md)                 |

## Good to know

- Facts are read, never typed: the version, the npm artifact, the permissions, the parts a
  package fills and the themes it ships come from `package.json`, the build and npm. A typed fact
  that differs is an error.
- A draft is accepted whatever the check says. The findings are the bar of a good page. Tips and
  notes never stand in the way of "ready".
- Use made-up sample data in every picture and text: no real names, mail addresses or keys.
- The check answers the same finding names in the terminal and with `--json`; fix by name instead
  of guessing from the message.

## Check a packed plugin before release

With CLI 0.3.18 or later, use `npx bitakit test --marketplace --json` on the trusted project.
Read failed and skipped checks. For a visual package, `--shots` captures its configured scenes
before checking. Review them. Check the packed plugin in a fresh host with its peers too.
A listing preview alone does not test the installed plugin. Servers derive extension metadata
from the packed record. Leave it out of handwritten listing fields.
