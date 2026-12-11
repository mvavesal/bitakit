---
'@bitakit/workflows': patch
---

`@bitakit/workflows` is new: an organization's workflows. A start (by hand, a schedule, an app
event, an integration's event) and steps that run in order; a step with several ways out (the
built-in condition) sends the run down one. Steps and starts are files of any plugin
(`server/contributions/workflow-steps/<name>.ts`, `workflow-triggers/<name>.ts`). A draft is saved
with each change and published as the version that runs; runs are jobs (five tries, going on after
the last finished step), kept step by step with each step's values, result and way. Three tables,
each the organization's own. `/workflows` lists them; `/workflows/<id>` edits the path, publishes,
runs and shows the runs. Both screens are replaceable (`workflows.list`, `workflows.editor`).
