# @bitakit/email-designer

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- 2443a26: `BackLink` in `@bitakit/ui/components`: the small "← All …" link above a page's title, a ghost
  button with the router's link (`as={Link}`). The email designer uses it instead of its own link.
  The Emails list is a plain table like the other lists, and an empty list shows its "New email"
  button once, in the header.
- 2d4a610: The email designer brings its screens: `/email-designer` (list, new email from a starting email)
  and `/email-designer/<id>` (canvas, properties, save, publish, preview, test send, archive), with
  the action `email-designer.open` and the client service `email-designer.emails`. Each screen is a
  replaceable part: one file `ui/slots/email-designer.list.tsx` or `email-designer.editor.tsx` in the
  app or a plugin replaces it. `@bitakit/email-designer/standard` exports the screens and the
  standard designer kit; `documents.create` and `documents.get` take the default language when none
  is given; `EmailDesigner` has `keepComponents`.

  `@bitakit/ui/designer` is new: the designer frame, toolbar, properties panel, selection frame,
  floating toolbar, insert button and `Sortable` (moved from KnightCMS), and `cardSurface` /
  `cardInteractive` in `@bitakit/ui/components`. `@bitakit/property-inspector/standard` is new: an
  inspector kit drawn with `@bitakit/ui` and `StandardInspectorProvider`.

- 3eac26b: New package `@bitakit/email-designer`: emails designed from blocks. The canvas, fourteen standard
  blocks and six starting emails (moved from KnightCMS; block ids unchanged), a store on its own two
  tables with versions, languages and publishing, the rendering to HTML (MJML) and the sending of a
  published email through the app's email provider. An app that keeps documents elsewhere fills
  `EmailDocumentStore` and uses the same rules (`@bitakit/email-designer/render`).
- 220eb39: `Table` gets `framed` for a list that stands on a page: the card frame, a muted header band,
  comfortable rows and padding inside the frame. Plain tables keep their outer columns in line with
  the text around them. The workflows, runs and emails lists use the framed look.
