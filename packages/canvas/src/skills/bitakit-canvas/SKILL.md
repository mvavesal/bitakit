---
name: bitakit-canvas
description: 'Inspect the active visual editor, document, draft revision, selection and supported operations in BitaKit Canvas, or connect an editor to @bitakit/canvas.'
---

# Work with an open editor

- Read the installed Canvas and editor AGENTS.md files. Check that the client runtime has `canvas.session`. Inspect the current view through `getService(services, canvasSession).inspect()` in the host. A null result means no editor is attached.
- Identify the editor, document ID, locale, view and selection. Inspect again before acting. Stop if the target or revision changed. Resolve a request about the selection to its original stable ID.
- Use only the operations advertised by that editor through its authorized native API. For Email designer, check operations with its native session before applying them. A local revision describes the observed draft. Save with the server record version.
- Treat selection labels as user content. The session reports metadata in the running app. It grants no access to a browser from a remote agent. Obtain explicit authorization before sending or publishing anything.
