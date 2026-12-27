# The page text and the other documents

The item page's text is `marketplace/README.md`. It is written for someone choosing, not for
someone already using the package. Without that file the marketplace shows the package's own
README, a developer reference, and the check answers `text-is-package-readme`.

## Which document says what

| Document                             | Reader                           | Content                                       |
| ------------------------------------ | -------------------------------- | --------------------------------------------- |
| `marketplace/README.md`              | Someone choosing                 | The page outline below                        |
| `README.md` (the package, on npm)    | A developer using it             | A short reference; links to the documentation |
| `AGENTS.md` (shipped in the package) | An agent building an app with it | What it adds, its IDs, what the app must keep |
| The documentation (the `docs` link)  | Someone doing a task             | How-to guides                                 |

## The title and the summary

Both are listing fields ([listing.md](listing.md)); cards show them, so they are the first words
anyone reads.

- **Title**: up to 30 characters. The item's name as people say it; leave out "BitaKit" and
  "plugin", every item is one.
- **Summary**: one sentence of 40 to 120 characters that says what a person can do with the item.

Summaries, for a plugin that shows prices in a chosen currency:

- Good: "Show prices in the currency each person chooses, with a one-click discount."
- Bad (`summary-default`): "Price badge plugin for BitaKit apps."
- Bad (`summary-short`): "A price badge."
- Bad (`summary-long`): "Price badge is a plugin that adds a page, three Actions, a service, a setting and an event to show a price in a currency."

The last one also lists parts instead of saying what a person can do; the "What you get" table
does that. A summary such as "A powerful and flexible pricing solution for modern apps." passes the lengths and
still says nothing: name the thing a person does.

## The page outline

`npx bitakit marketplace init` writes this outline into `marketplace/README.md`, with a note in
an HTML comment under each heading. It leaves out "Set it up", "Configuration" and "Permissions"
while the package has nothing for them: add the heading yourself when that changes. Keep the
headings as they are; the check finds a section by its heading.

The outline already shows the first picture the scene list will make. Until
`npx bitakit marketplace shots` has written that file, the check answers
`text-picture-not-listed`.

```markdown
# <Title>

<What it does and for whom: two or three sentences.>

![<What the picture shows>](screenshots/01-overview-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->
<!-- END:bitakit-provides -->

## Set it up

## How to use it

## Configuration

<!-- BEGIN:bitakit-configuration -->
<!-- END:bitakit-configuration -->

## Permissions

## Extend it

## Good to know

## Support
```

| Section            | On the page                        | What to write                                                                                                               |
| ------------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `## What you get`  | Always                             | The generated table; one sentence above it when the table needs one                                                         |
| `## Set it up`     | When the listing names setup steps | Only what a person has to do: an environment variable, an account at another service, a choice for the app, a database step |
| `## How to use it` | Always                             | Two to five steps a person does, in the order they do them, with a picture                                                  |
| `## Configuration` | When the package has settings      | The generated table; one sentence per setting where the name does not say it                                                |
| `## Permissions`   | When the package adds permissions  | One line per resource that says why the package needs it; name the resource as the package declares it                      |
| `## Extend it`     | When other plugins can build on it | The slots, events and Actions other plugins can use, each with one sentence                                                 |
| `## Good to know`  | When there is something            | Limits, where data lives, what it does not do                                                                               |
| `## Support`       | When there is a place to ask       | Where to ask and report problems; the documentation link                                                                    |

Remove an optional section that has nothing to say rather than writing "None". "What you get"
and "How to use it" always stay, and each needs text of its own: a heading with nothing under it
but a note or an empty generated block counts as missing (`text-section-missing:how-to-use`).

## Rules

- 800 to 6000 characters. HTML comments (the outline's notes, the markers) do not count.
- No install commands (`npm install …`, `pnpm add …`): the marketplace generates the install
  steps from the listing. The check answers `text-repeats-install`.
- Only the pictures of `marketplace/screenshots/`, written as `screenshots/<file>`, and the
  cover. The marketplace shows no other picture in a page text (`text-picture-not-listed`), also
  not the icon: cards and the page's head show that one. A picture written by reference
  (`![alt][name]`) counts like an inline one.
- No raw HTML; the marketplace drops it (`text-raw-html`). Markdown tables, lists and links
  render.
- Links go to https addresses (the handbook, the source on GitHub) or `#section` headings. A
  relative path opens only one of the listing's pictures; any other one shows as plain text
  (`text-link-relative`).
- "Set it up" and the listing's setup steps go together: steps in the listing need the section
  with its explanation under the heading (`text-section-missing:set-it-up`), and the section
  needs steps in the listing (`setup-undeclared`). See [listing.md](listing.md).
- Longer reference material goes to the documentation; link it with `docs`.

## The intro

Two or three sentences under the title: what it does and for whom.

- Good: "Price badge shows a price in the currency each person chooses in Settings. Put it next
  to a product, a plan or a checkout total; one click applies a discount and another brings the
  list price back."
- Bad: "This package is a BitaKit plugin with the ID `price-badge`. Install it and the app
  discovers it on the next build; nothing needs registering."

The bad one is true and useless here: it says how the package is wired, which is the same for
every item, and nothing about what a person gets.

## Generated tables

Two parts of the text are generated from what the package offers (its pages, Actions, settings,
services, slots, events and server operations, read from the source):

| Section            | Begins with                            | Ends with                            |
| ------------------ | -------------------------------------- | ------------------------------------ |
| `## What you get`  | `<!-- BEGIN:bitakit-provides -->`      | `<!-- END:bitakit-provides -->`      |
| `## Configuration` | `<!-- BEGIN:bitakit-configuration -->` | `<!-- END:bitakit-configuration -->` |

- `npx bitakit marketplace init` and `npx bitakit marketplace check` fill them. Run the check
  again after you add an Action or a setting and the tables follow.
- The tables are made from declarations written as literals. While a source file is not (a
  settings record kept in a constant and handed to `defineSettings`, for example), the check
  leaves the tables as they are and names the file in the tip `tables-not-refreshed`. Write the
  declaration as a literal, or take the markers out and keep the tables by hand.
- Never write between the markers: that text is replaced. Everything outside stays as you wrote
  it.
- A text without a pair of markers keeps that part as it is. Put the markers back to get the
  table again.
- `bitakit build` writes the same record into the package as `dist/plugin.provides.json`.

## A finished page

For the plugin `price-badge`, whose listing names one setup step:

````markdown
# Price badge

Price badge shows a price in the currency each person chooses in Settings. Put it next to a
product, a plan or a checkout total; one click applies a discount and another brings the list
price back.

![A price in the chosen currency](screenshots/01-overview-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What     | Details                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Pages    | `/price-badge`, `/settings/price-badge`                                                                          |
| Actions  | `price-badge.discount` (Apply 10% discount), `price-badge.open` (Price badge), `price-badge.reset` (Reset price) |
| Settings | `price-badge.currency`                                                                                           |
| Services | `price-badge.price`                                                                                              |
| Events   | `price-badge.changed`                                                                                            |

<!-- END:bitakit-provides -->

## Set it up

People choose among euro, US dollar, pound sterling and yen. Name the ones your app sells in, in
`bitakit.config.ts`:

```ts
configOverrides: { 'price-badge': { currencies: ['EUR', 'USD'] } },
```

## How to use it

1. Open **Price badge** in the navigation. The badge shows the list price.
2. Choose **Apply 10% discount**. The badge shows the lower price and the note "Discounted by
   10%."
3. Open **Settings**, then **Price badge**, and choose a currency. The badge follows at once.

![The discount on a phone](screenshots/06-discount-phone.png)

## Configuration

<!-- BEGIN:bitakit-configuration -->

| Setting                | Default | Scope |
| ---------------------- | ------- | ----- |
| `price-badge.currency` | `"EUR"` | user  |

<!-- END:bitakit-configuration -->

Each person chooses their own currency: euro, US dollar, pound sterling or yen.

## Extend it

- `price-badge.changed` is emitted with the new amount after a discount or a reset. Listen to it
  to update a total of your own.
- `price-badge.discount` and `price-badge.reset` are Actions: bind them to your own buttons.

## Good to know

- The price lives in the browser's memory; a reload starts at the list price again.
- It converts nothing: the amount stays, the currency sign and format change.
- No server code, no database, no permissions.
````

## A how-to guide for the documentation

A page text shows what the item is; a how-to guide walks through one task. Guides live in the
documentation the `docs` link points to, one task per guide:

```markdown
# <A title that names the task>

<One sentence: what the reader has at the end.>

## Before you start

## Steps

## Check the result

## Next
```

- **Before you start**: what must be there first (the package installed, an account, a value).
- **Steps**: numbered, one action each, with the complete file or command.
- **Check the result**: what the reader sees when it worked, and the first thing to check when it
  did not.
- **Next**: one or two links to the guides that follow.
