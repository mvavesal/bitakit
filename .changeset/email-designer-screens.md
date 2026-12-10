---
'@bitakit/email-designer': patch
'@bitakit/property-inspector': patch
'@bitakit/ui': patch
---

The email designer brings its screens: `/email-designer` (list, new email from a starting email)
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
