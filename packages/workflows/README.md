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
