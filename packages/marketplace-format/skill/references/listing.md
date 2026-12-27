# The listing: what you write and what is read

A listing is the record of one version of an item. You do not write it:
`npx bitakit publish --dry-run` builds it from `package.json`, npm, the build and the
`marketplace/` folder and prints it. `marketplace/listing.json` holds only the few fields a
person decides.

## What a person writes

```json
{
  "title": "Price badge",
  "summary": "Show prices in the currency each person chooses, with a one-click discount.",
  "docs": "https://example.com/docs/price-badge",
  "needs": {
    "setup": ["Name the currencies your app sells in: `configOverrides['price-badge'].currencies`."]
  }
}
```

| Field         | Rule                                                                                   | Without it                                                       |
| ------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `title`       | Up to 30 characters                                                                    | `bitakit.title` in `package.json`, else the plugin's ID in words |
| `summary`     | One sentence of 40 to 120 characters that says what a person can do with the item      | `description` in `package.json`                                  |
| `docs`        | An `https` address of the documentation                                                | `homepage` in `package.json`, when it is `https`                 |
| `needs.setup` | Up to 6 lines, one step each, in the imperative ("Add `MAIL_URL` to the environment.") | No setup step on the item page                                   |

A typed field wins over the value read from `package.json`. See
[page-text.md](page-text.md#the-title-and-the-summary) for good and bad summaries.

### Setup steps

`needs.setup` is what a person must do after installing that nobody else can know: set an
environment variable, register an address at another service, make a choice for the app, run a
database step. The marketplace shows these lines in the install steps, and
`npm create @bitakit/app` prints them under "Before it works".

- What `npx bitakit setup` writes into the app is no step: it publishes the package's operations,
  grants its permissions to the owner and admin roles and adds the files of its `template/`
  folder (a route, a service, a link in the navigation). `bitakit build` records the first two;
  the guide of `@bitakit/cli` (`node_modules/@bitakit/cli/AGENTS.md`) describes the folder.
- A package without such a step leaves `needs.setup` out.
- More than 6 steps, or a step that needs explaining, goes into the page text's "Set it up"
  section; the line in the listing stays short.
- The two go together. Steps in the listing without a "Set it up" section give
  `text-section-missing:set-it-up`; a "Set it up" section without steps in the listing gives
  `setup-undeclared`.

## What is read for you

Never type these. A typed fact that differs from the package is an error.

| Field                     | Read from                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `id`                      | Written into `listing.json` by the first hand-in; do not invent it                                 |
| `version`, `artifact`     | `package.json` and npm (the version must be published there before a hand-in)                      |
| `kind`, `format`          | An npm package is always the same kind; the command writes both                                    |
| `product`                 | `bitakit.memberOf` in `package.json`; without it the item is for every BitaKit app                 |
| `needs.plugins`           | `bitakit.dependencies` in `package.json`                                                           |
| `permissions`, `contains` | The build's records in `dist/`; the marketplace fills them in from the npm package                 |
| `icon`, `cover`           | `marketplace/icon.svg`, `marketplace/cover.png`                                                    |
| `images`                  | The pictures of `marketplace/screenshots/`, in file-name order                                     |
| `videos`                  | The MP4 files of `marketplace/videos/`, at most three; a picture with a video's name is its poster |
| `readme`                  | `marketplace/README.md`, else the package's own README                                             |

Do not invent a category, a kind or a hash: categories belong to the marketplace, and the rest is
read.

## The `marketplace/` folder

```text
marketplace/
  listing.json     the fields above
  README.md        the page text (page-text.md)
  shots.json       the scene list of the pictures command (pictures.md)
  icon.svg         square
  cover.png        2:1
  screenshots/     written by npx bitakit marketplace shots
  videos/          optional
```

`shots.json` is a tool file: it is not part of the listing and is not handed in. It is never
listed as a file without a role; keep it.

## `package.json`

The check's tips are about fields a marketplace and its search read from the package:

- `keywords` that say what the item is for (`keywords-missing`).
- `repository`, so people can read the source and report problems (`repository-missing`).
- `homepage` as an `https` address, or `docs` in the listing (`docs-missing`).
- `AGENTS.md` at the package root and in `files` (with `CLAUDE.md`), so an agent that builds an
  app with the package gets its guide (`agents-guide-not-shipped`).
- `bitakit.plugin` must be there, or apps cannot discover the package (`not-a-plugin`, an error).

## See the result

```sh
npx bitakit publish --dry-run          # the listing, the files and the page check
npx bitakit publish --dry-run --json   # the same as data
```

Nothing is sent and nothing is written. The `--json` answer holds `ok`, `listing`, `files`,
`hints`, `ignored` and `check`, and `issues` when something stops the hand-in: fix every one.

- `check` is the page check of what would be handed in: `ready` and `findings`, the list of
  `npx bitakit marketplace check`. The fixes and the generated tables come from that command.
- `ignored` names files in `marketplace/` that have no role on the page.
