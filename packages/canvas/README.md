# @bitakit/canvas

![BitaKit Canvas. Connect to an open editor.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/canvas.webp)

Inspect the active view of a visual editor from another plugin in the same BitaKit app. The editor keeps its document, rendering, selection and undo history.

## Install

```sh
npm install @bitakit/canvas
npx bitakit init --update-agent-files
```

Open an email in a compatible Email designer. In a client Action or service, read the current view when the user asks for help.

```ts
import { getService } from '@bitakit/core';
import { canvasSession } from '@bitakit/canvas';

const view = getService(services, canvasSession).inspect();
if (view)
  console.log(
    view.editor,
    view.operations.map((operation) => operation.id),
  );
```

The snapshot names the document, locale, view, persisted version, local draft revision, selection and operations. It contains no document body. The last editor attached owns the session until it closes. An idle session returns `null`.

## Connect an editor

```ts
const detach = getService(services, canvasSession).attach({
  editor: 'notes',
  viewId,
  documentId,
  operations: [{ id: 'rename', label: 'Rename a note' }],
  read: () => ({ draft: editor.current, version: editor.version, locale, selection: null }),
});
```

Call `detach()` when the view closes. Replace the draft reference on edits or return a changing revision number. The runtime compares the draft it observes on each read. Selection alone does not increment the revision. A stored version and the editor's own permission checks still govern writes.

This is local discovery. An external agent needs a separately authorized host connection. Canvas neither synchronizes documents nor runs operations.
