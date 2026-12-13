# Workflows

Say what should happen when something happens: a trigger (by hand, on a schedule, an app event or an integration's event) and steps with branches. Workflows are kept as drafts and published versions, and every run is carried out durably, step by step, with each step's result.

![A workflow with a condition and two branches](screenshots/01-editor-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/workflows`, `/workflows/[id]` |
| Actions | `workflows.open` (Workflows) |
| Services | `workflows.manage` |
| Slots it offers | `workflows.editor`, `workflows.list` |
| Events | `workflows.finished` |
| Agent skills | `bitakit-workflows` — Set up or debug BitaKit workflow automation, triggers, reusable flows and test runs with @bitakit/workflows. |
| Server operations | `workflows.cancel` (workflows: manage), `workflows.catalog` (workflows: manage), `workflows.create` (workflows: manage), `workflows.get` (workflows: manage), `workflows.list` (workflows: manage), `workflows.publish` (workflows: manage), `workflows.remove` (workflows: manage), `workflows.replay` (workflows: manage), `workflows.run` (workflows: manage), `workflows.runs` (workflows: manage), `workflows.save` (workflows: manage), `workflows.start` (workflows: manage), `workflows.switch` (workflows: manage), `workflows.try` (workflows: manage), `workflows.uses` (workflows: manage), `workflows.versions` (workflows: manage) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations in `bitakit.config.ts` (`server: { publish: ['workflows.*'] }`): the list and the editor call them from the browser. Runs are jobs of `@bitakit/jobs` in the app's own database.

## How to use it

1. Open **Workflows** and create a workflow.
2. Choose what starts it: a person, a schedule, an event of the app or of a connected service.
3. Add steps and conditions; a condition splits the way into **Yes** and **No**.
4. **Try** the draft: it runs as a test with the data its trigger would give, and nothing leaves the app.
5. Publish it: from then on it runs by itself, and the list shows each workflow's last run.

![Workflows with what starts them, their state and the last run](screenshots/05-list-laptop.png)

## Permissions

- `workflows` (manage): create, change, publish, start and stop workflows and read their runs.

## Extend it

Steps and triggers are files: `server/contributions/workflow-steps/<name>.ts` and `workflow-triggers/<name>.ts`. Every integration's actions and events show up as steps and triggers by themselves.

## Good to know

- Runs are jobs: a run goes on after a restart, and a finished run can be replayed as a test, with its steps and its data.
- A draft never runs; a change becomes live only when it is published.
