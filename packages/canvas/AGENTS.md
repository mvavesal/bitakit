# BitaKit Canvas

Use `@bitakit/canvas` to inspect one foreground editor in a client runtime. Run `npx bitakit init --update-agent-files` for the bundled `bitakit-canvas` skill.

- Import `canvasSession` from the package and read `getService(services, canvasSession).inspect()` in a client service or Action. Check `app.has('canvas.session')` if optional.
- A snapshot is metadata. It grants no right to invoke operations or access content. Keep labels and document identifiers inside the authorized view.
- Attach the active view with `attach({ editor, documentId, viewId, operations, read })`. Return a stable draft reference or change counter and the current locale, server version and selection. Call the returned cleanup on close. Stale cleanup is safe.
- A replacement view supersedes the earlier one. No view is restored automatically. After runtime stop, inspection returns null and attachment fails.
- Use the editor's native command and permission model. The observed revision is local to this runtime. For persistence, use the server version.
