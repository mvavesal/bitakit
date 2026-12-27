# @bitakit/email-designer consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## Agent skill

Use `npx bitakit init --update-agent-files` to copy the bundled `bitakit-email-designer` skill into your project's agent folders. Build and preview BitaKit email templates, blocks and translations in @bitakit/email-designer. Check delivery prerequisites when a designed email cannot be sent.

## Canvas

Install the optional `@bitakit/canvas` plugin for local view discovery. The default editor attaches its current record to `canvas.session`. For an embedded editor, pass the native session from `onSession` to `emailCanvasView(session, { viewId, documentId, locale, version })` from `@bitakit/email-designer/canvas`. Attach the returned view, detach on close and reattach after a record version change. Keep the document and mutation authority in the native editor. Inspecting a view grants no access to send or publish.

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
| `@bitakit/email-designer/standard`  | the ready screens and their parts, to build a screen of your own from     |

A saved email names its blocks by id (`email-blocks.heading`, …). These ids never change, so an
email designed in one app opens in another.

## The ready screens

An app that installs the package gets two pages without writing one:

- `/email-designer`: the list (search, status, "New email" from one of the starting emails);
- `/email-designer/<id>`: the designer (canvas, properties, Save, Publish, Preview, and in the
  … menu "Send a test email", "Unpublish" and "Archive").

The action `email-designer.open` ("Emails") links to the list. It has no place of its own: the app
puts it where it wants it, for example with an Action of its own
(`href: '/email-designer'`, `slots: ['shell.navigation']`). In an app with the Shell,
`npx bitakit setup @bitakit/email-designer` writes that Action (`src/actions/emails.ts`), publishes
the operations and grants `emails` to owner and admin; an app created with the package has it all.

**Each screen is a replaceable part.** One file in the app, or in any plugin, replaces it; nothing
else changes:

| File                                     | Replaces     | Receives                           |
| ---------------------------------------- | ------------ | ---------------------------------- |
| `src/ui/slots/email-designer.list.tsx`   | the list     | nothing                            |
| `src/ui/slots/email-designer.editor.tsx` | the designer | `payload: { documentId, locale? }` |

`npx bitakit slots` shows who draws each part. A replacement builds on the same pieces
(`@bitakit/email-designer/standard`): `EmailList`, `EmailEditor`, `EmailStatus`, `emailPath`,
`emailName`, and `useStandardDesignerKit()` (the frame, panels, block picker and drag and drop the
canvas needs, drawn with `@bitakit/ui`). The browser reaches the operations below through the
client service `email-designer.emails` (`list`, `get`, `create`, `save`, `publish`, `archive`,
`history`, `restore`, `preview`, `send`); it needs them published.

`EmailDesigner` takes `keepComponents={false}` where a saved component has no place to stay: the
ready designer sets it, because it has no component library yet.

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
list, a `create` or a `get` without one means.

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

- The ready screens handle emails in one language (`defaultLocale`), and have no pages for
  components and looks, no media library and no icon picker yet; number, colour and date
  properties use plain controls. An app that needs more replaces a part or passes its own
  `DesignerKit` to `EmailDesigner`.
- The server renders with the standard blocks; a block another plugin adds is known to the canvas
  only.
- `send` is one email per address (no cc or bcc: `@bitakit/email` has none).
- The canvas class names start with `cms-email-`; installed plugins draw with them.

## Extension authoring

Use `npx bitakit add email-template brand/welcome`, `npx bitakit add email-style brand/ocean`
or `npx bitakit add email-block brand/rule`. Omit `brand/` in a plugin package.
`defineEmailStyle` uses the existing brand parser. Style IDs follow the same naming
rule as templates. New drafts apply the selected style once and keep their own snapshot.
The template style remains the default. Blocks run in both the editor and server renderer.
Keep them safe on both sides and export the consuming package's server half. Templates
and styles are client contributions. Test the packed plugin and preview its custom block.
