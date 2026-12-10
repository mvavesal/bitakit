# @bitakit/email-designer consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

Emails designed from blocks, in any app: the canvas, fourteen standard blocks and six emails to
start from, a store with versions, languages and publishing, the rendering to HTML (MJML) and the
sending of a published email through the app's email provider (`@bitakit/email`).

It needs `@bitakit/data` (two tables), `@bitakit/property-inspector` (the properties of a block)
and, to send, an email provider.

## The parts

| Import                              | What                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------- |
| `@bitakit/email-designer`           | the document model, `toMjml`, shared pieces, looks, the storage contract  |
| `@bitakit/email-designer/react`     | `EmailDesigner`, the canvas (browser)                                     |
| `@bitakit/email-designer/steps`     | checked changes to a document (`applyEmailOps`), for tools and assistants |
| `@bitakit/email-designer/blocks`    | `standardBlocks`, and `block()` to write a block like them                |
| `@bitakit/email-designer/templates` | `standardTemplates`                                                       |
| `@bitakit/email-designer/render`    | server only: `renderEmail`, `publishedEmail`, `filledEmail`               |

A saved email names its blocks by id (`email-blocks.heading`, …). These ids never change, so an
email designed in one app opens in another.

## A plugin adds a block or a starting email

`contributions/email-blocks/<name>.ts` (`defineEmailBlock`) and
`contributions/email-templates/<name>.ts` (`defineEmailTemplate`); the id is `<plugin>.<file name>`.
The service `email-designer.catalog` (`emailCatalog`) holds the standard ones plus these.

## Documents

Three kinds: `email-templates`, `email-components` (pieces several emails share, such as a header)
and `email-styles` (looks). A document has one row per language. Its data is
`{ name, description?, icon?, category?, payload }`; `payload` is the designed email as JSON text.

Every change adds an entry to the document's history and raises its `version`; a write names the
version it read, so two people never overwrite each other (`EMAIL_CONFLICT`). Publishing marks one
entry of the history as the one that is sent; later changes are not sent until published again.

### Operations (publish them with `server: { publish: ['email-designer.*'] }`)

| Operation                                                                  | Permission        |
| -------------------------------------------------------------------------- | ----------------- |
| `documents.list`, `.get`, `.history`                                       | `emails: read`    |
| `documents.create`, `.save`, `.restore`, `.archive`                        | `emails: edit`    |
| `documents.publish` (`published: false` takes it back)                     | `emails: publish` |
| `preview` (any designed email as HTML), `render` (a published one, filled) | `emails: read`    |
| `send` (a published one, filled, to up to ten addresses)                   | `emails: send`    |

Refusals carry `reason`: `EMAIL_NOT_FOUND`, `EMAIL_NOT_PUBLISHED`, `EMAIL_VALIDATION` (names the
missing placeholders), `EMAIL_CONFLICT`, `EMAIL_MAIL_FAILED`.

Settings (`configOverrides['email-designer']`): `defaultLocale` (default `en`) is the language a
list without one means.

## An app that already keeps documents elsewhere

`EmailDocumentStore<Who>` is everything the email code needs from the place that keeps the
documents. Fill it from your own store and call `publishedEmail` / `filledEmail` with it; the
package's tables stay unused when the package is set to `false` in the app's `packages`. KnightCMS
does this: its content engine fills the contract, so a workspace's emails stay where they are.
What the email code refuses with is `EmailError` (`code`, `status`); turn it into your own error.

## Styles and texts

`styles.css` carries the canvas rules; they use the app theme only. `emailDesignerSay` gives the
English texts for the keys the designer and the blocks ask for (`say(key)`).

## Open points

- The canvas needs a host kit (`DesignerKit`: frame, panels, picker, drag and drop). The package
  brings none yet, so there is no ready screen for an app without one.
- The server renders with the standard blocks; a block another plugin adds is known to the canvas
  only.
- `send` is one email per address (no cc or bcc: `@bitakit/email` has none).
- The canvas class names start with `cms-email-`; installed plugins draw with them.
