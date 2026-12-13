# @bitakit/workflows

An organization's workflows: a start (by hand, a schedule, an app event, an integration's event)
and steps that run in order, with a condition's ways as lanes. Each run is kept step by step.
Steps and starts are files of any plugin:

```ts
// server/contributions/workflow-steps/notify.ts
export default defineWorkflowStep({
  label: 'Tell the team',
  settings,
  run: async ({ settings }) => ({}),
});
```

`/workflows` lists them, `/workflows/<id>` edits, publishes and shows the runs. See `AGENTS.md`.

## Canvas

With the optional `@bitakit/canvas` plugin, the Steps tab attaches its graph to `canvas.session`.
The inspected selection identifies the open step by its block ID and definition. The Runs tab
and a closed editor detach the view. Embedded editors can attach `workflowCanvasView(viewId,
documentId, current)` with a callback returning `{ view, selected }`, where `selected` is a block
ID or null. Use an immutable graph and reattach on document changes. Save through the normal
workflow operations with the expected server version. Inspection never authorizes a run.

## Extension authoring

From a host with this package, run `npx bitakit add workflow-step reports/count`
or `npx bitakit add workflow-trigger reports/updated`. A package author omits the
`reports/` prefix. The step example reports test mode. The trigger starts nothing
until you map the verified event to an owner, key and data. Run `npx bitakit test`.
