# @bitakit/workflows consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## Agent skill

Use `npx bitakit init --update-agent-files` to copy the bundled `bitakit-workflows` skill into your project's agent folders. Set up or debug BitaKit workflow automation, triggers, reusable flows and test runs with @bitakit/workflows.

## What it is for

An organization's workflows: something starts one (a person with "Run now", a schedule, an app
event, an integration's event), then its steps run in order. A step with several ways out (the
built-in condition) sends the run down one of them. Every run is recorded step by step: the values
each step got, its result, the way it took.

It needs `@bitakit/data` (four tables, each the owner's own – the request's owner as the app's
database decides it, by default its organization: `Workflow`, `WorkflowRun`,
`WorkflowStep`, `WorkflowVersion` – each published version) and `@bitakit/jobs` (a run is a job: tried again up to five times, going on after
the last finished step; a schedule is a chain of jobs, one per time). With
`@bitakit/integrations` in the app, each connected service's events start workflows and each of
its actions is a step; without it, they are simply not offered.

Workflows are stored in the format of KnightCMS's visual workflows (blocks, links by way out,
groups, `values.inputBindings`): its stored workflows can move here without a data move.

Before publishing, a person tries the draft (`workflows.try`): a test run. A test run's steps get
`test: true`; a step with an effect outside (an email, a payment, a change of data) then answers
what it would do instead of doing it – the built-in integration actions do so. A published graph
with `executionMode: 'test'` runs every start as a test. `workflows.replay` runs a finished run's
steps with its data again, as a test.

A reusable flow is a workflow with `graph.kind: 'component'`: no trigger, one first step, named
`inputs`. Two built-in steps run one: `workflows.call` ("Run a reusable flow") and
`workflows.for-each` ("For each item", up to 100 items, one after the other, stopping at a failed
one). Their values: `component: { id, revision, latest? }` (absent `latest`: the latest published
version; `latest: false` stays on `revision`), `bindings` (a value per input), for-each `items` and
`maxItems`. A run pins the flows it calls when it starts (5 levels deep, 1 MB at most); the flow
runs inside the step as a run of its own (`parentId`), with the caller's data plus `input` (the
bound values), `call` and, per item, `loop: { item, index }`. That run never stays open: it goes on
with its caller's next try, and it ends when its caller ends (failed, stopped, deleted, or over its
step's time). A flow a published workflow runs cannot be deleted.

## Set it up

`npx bitakit setup @bitakit/workflows` writes all of this; an app created with the package has it.

```ts
// bitakit.config.ts
export default defineBitaKit({ server: { publish: ['workflows.*'] } });
```

```ts
// src/roles.ts: who edits, publishes, runs and looks at runs
owner: { workflows: ['manage'] },
admin: { workflows: ['manage'] },
```

```ts
// src/actions/workflows.ts: the page in the app's navigation
export default defineAction({
  title: 'Workflows',
  icon: Hierarchy,
  href: '/workflows',
  slots: ['shell.navigation'],
});
```

Run the app's migration after installing: the three tables come with the package.

## A step

```ts
// server/contributions/workflow-steps/notify.ts – the id is `<plugin>.notify` and never changes
import { defineWorkflowStep } from '@bitakit/workflows';
import { z } from 'zod';

export default defineWorkflowStep({
  label: 'Tell the team',
  description: 'Posts a message to the team inbox.',
  settings: z.object({ text: z.string().min(1).meta({ title: 'Message' }) }),
  requires: ['inbox.messages'], // offered only when the app has this service
  async run({ settings, ownerId, key, test, actorId, signal, services }) {
    // `key` is the same each time this step of this run is tried: use it against doing twice.
    // `test`: show what would happen instead. `actorId`: whom the run acts for – who started it,
    // else who published the version that runs.
    if (test) return { output: { preview: true, text: settings.text } };
    return { output: { sent: true } };
  },
});
```

- `settings` is a zod object; `.meta({ title, description, placeholder, choices, multiline })`
  shapes the form. A setting may be written as a reference (`{{data.amount}}`); the run fills it
  in, then the step's `settings` check it.
- `ways: { yes: 'Yes', no: 'No' }` gives a step several ways out; `run` answers `{ way: 'yes' }`.
  Without `ways` a step has one ("next").
- A step that throws ends its run as failed, with the step's name and the message. A step has
  60 seconds (a reusable flow's whole run counts as its caller's step); its result at most 2 MB. Result fields named like a secret (`token`, `apiKey`,
  `password`, …) are kept as `[hidden]`, in the history and for later steps.
- A step the server stopped in the middle of runs again on the run's next try, with the same
  `key`. One that must not happen twice, and whose receiver cannot tell a repeat by that key (an
  email, a payment), says `once: true`: then its run ends there and says that it may be done
  already. An integration's action is such a step. Test runs are not bound by it.

## A trigger

```ts
// server/contributions/workflow-triggers/note-shared.ts
import { defineWorkflowTrigger } from '@bitakit/workflows';

export default defineWorkflowTrigger({
  label: 'A note is shared',
  event: 'notes.shared',
  // Which organization's workflows start, a key that names this event (each starts once), the data.
  start: (event) => ({ owner: event.organizationId, key: event.id, data: { title: event.title } }),
});
```

`settings` with `matches(settings, data)` lets a workflow start for some events only. The
built-in starts are `workflows.manual` and `workflows.schedule`: `kind` `cron` (default; `cron`,
`timezone`, optional `start`/`end`), `once` (`start`) or `interval` (`every` N `unit` from
`start`, until `end`); moments are written in the schedule's time zone, like `2026-12-24T09:00`.
`scheduleSlots(settings, after)` gives its next times.

A trigger may `load` what the runs start from (a record the event names) – once per event and
only when a workflow starts from it. `engine.dispatch(event, data)` gives an app event to the
triggers as the bus would, but awaited (an app that opens the owner's place around it, or waits
for the runs to be written); it returns how many runs started.

A run of its own that ends is announced as the event `workflows.finished` (owner, workflow, its
name, run, status, error, mode, actor): tell people about a failed workflow from it.

## Values from the run

A step's field may hold `{{…}}` references. The start's data is read by its names: an
integration's event gives `{{type}}`, `{{id}}` and its facts as `{{data.amount}}`; "Run now"
gives `{{startedBy.name}}` and the data it was given; a schedule `{{slot}}` (the time it ran for);
in a reusable flow `{{input.<name>}}`, in a for-each `{{loop.item}}` and `{{loop.index}}`. Besides:
`{{steps.<step>.<field>}}` (an earlier step's result), `{{run.id}}`, `{{run.startedAt}}`,
`{{workflow.id}}`. One reference keeps its kind (a number stays a number); text around references
makes a text. A missing value fails the step; it never guesses.

An app adds its own values every reference may read (its settings, say) by providing the service
`workflowSources` (`{ read({ ownerId, workflowId, runId, actorId, test, data }) }`), read once per
run; they win over the run's data of the same name. A `read` that throws is no answer: the run, and
the one that called it, are tried again like after a database that was away. A step gets everything
its references read as `sources`, for values it fills in itself.

`workflowOwners` (`{ paused(ownerId) }`), optional: while it says an owner is paused (the app switched its
workflows off), events start nothing and schedule slots start no run but keep their next slot. Starts by hand are the
app's to refuse.

## What people see

- `/workflows`: the organization's workflows with their start, state (Draft, On, Off, On ·
  changes not published) and last run; "New workflow" asks for a name and what starts it.
- `/workflows/<id>`: the steps as a path from the start; a condition's ways as lanes side by side
  (stacked on a phone). Every path ends with "Add step"; a step's … menu adds a step after it or
  removes it (a condition with its lanes, after asking). Each change is saved as the draft at
  once; Try runs the draft as a test; Publish checks it and makes it the version that runs. Run
  now (a workflow started by hand), … for its name and description, Turn off/on and Delete.
- Runs: the latest runs, checked again every few seconds while one is unfinished; a run's panel
  shows the data it started with and each step's values, result and way. Stop run ends an
  unfinished run after its current step; Replay as a test runs a finished one again.

Both screens are replaceable parts: a file `src/ui/slots/workflows.list.tsx` (the list) or
`src/ui/slots/workflows.editor.tsx` (the editor, `payload: { id }`) in the app or another plugin
draws instead. `npx bitakit slots` shows who draws each part.

## Code

```ts
const engine = getService(services, workflows);
engine.catalog(); // the starts and steps this app offers
await engine.start(ctx, { id }); // "Run now" for a published workflow that starts by hand
// A page of runs with their steps and the count; `filter` keeps runs by status, mode, error,
// trigger, revision, createdAt, startedAt, finishedAt (equals, in, lt, lte, gt, gte, contains,
// startsWith, endsWith; AND, OR, NOT).
await engine.searchRuns(ctx, { workflowId, filter, search, sort: '-createdAt', page, pageSize });
// The app's retention task: deletes finished runs after these days (every owner it reaches).
await engine.sweep({ finishedDays: 30, failedDays: 90 });
```

Every entry point reads its first row through the request's database (`as(ctx)`), so an app that
groups rows by something else than the organization (`defineDatabase(..., { owner })`) gets its
own grouping; runs started by events and schedules go on with that row's owner.

The path helpers the screens use are exported too: `insertStep`, `removeStep`, `withValues`,
`formValues`, `blockValues`, `bindingFromText`.

## Operations

All need `workflows: manage` and an active organization: `workflows.catalog`, `workflows.list`,
`workflows.get`, `workflows.create({ name, description?, trigger?, graph?, icon?, color? })` (it
starts with the trigger, the given steps, or empty),
`workflows.save({ id, expectedVersion, name?, description?, icon?, color?, graph? })`,
`workflows.publish({ id, expectedVersion })`, `workflows.switch({ id, enabled, expectedVersion })`,
`workflows.remove({ id, expectedVersion })`, `workflows.start({ id, data? })`,
`workflows.try({ id, data?, trigger? })`, `workflows.replay({ runId })`,
`workflows.runs({ workflowId, before? })`, `workflows.run({ id })` (with its pinned `graph`),
`workflows.cancel({ id })`, `workflows.versions({ id })`, `workflows.uses({ id })` (the workflows
that run a reusable flow).

Refusals carry a `reason`: `WORKFLOW_CHANGED` (someone changed it meanwhile), `WORKFLOW_GRAPH`
(the steps cannot be stored like this), `WORKFLOW_NOT_READY` (with `issues`, each `path` naming
the step and field), `WORKFLOW_NOT_PUBLISHED`, `WORKFLOW_NOT_MANUAL`, `WORKFLOW_OFF`,
`WORKFLOW_IN_USE` (a published workflow runs this reusable flow), `WORKFLOW_RUN_GOING` (replay
waits for the run to end).

## Limits

- 100 steps per workflow, 200 steps per run; the data that starts a run at most 100,000
  characters.
- No waiting steps and no loops: a run walks forward once (a for-each runs a reusable flow per
  item).
- Runs and published versions are kept until their workflow is deleted.
- The words are English; the screens' texts have translation keys (`workflows.*`).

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
