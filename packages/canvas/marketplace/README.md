# Canvas

Connect an assistant or a tool to the visual editor a person is using. When they ask about a selected block, the tool can identify the open document, language and block without maintaining a second copy of the draft.

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Services | `canvas.session` |
| Agent skills | `bitakit-canvas` — Inspect the active visual editor, document, draft revision, selection and supported operations in BitaKit Canvas, or connect an editor to @bitakit/canvas. |

<!-- END:bitakit-provides -->

## How to use it

Open a template in Email designer with Canvas installed. In a client Action, read `canvas.session` and call `inspect()`. You get the active view and the operations the editor supports. When the editor closes, inspection returns null.

For another designer, attach the current view with a stable document ID and a reader for its draft, selection and saved version. Release the attachment when the user leaves that view. Each runtime keeps its own session.

## Try it

Select a heading, read the selection and then change the heading text. The next inspection identifies the same block with a newer local revision. The saved version stays the same until the editor saves the draft.

Use the designer's own checks to apply edits. Canvas exposes metadata inside the app. A remote agent needs a separate authorized connection, and sharing a live draft between users requires a collaboration provider.
