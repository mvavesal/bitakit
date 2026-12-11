# @bitakit/workflows consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

An organization's workflows: something starts one (a person with "Run now", a schedule, an app
event, an integration's event), then its steps run in order. A step with several ways out (the
built-in condition) sends the run down one of them. Every run is recorded step by step: the values
each step got, its result, the way it took.

It needs `@bitakit/data` (three tables, each the organization's own: `Workflow`, `WorkflowRun`,
`WorkflowStep`) and `@bitakit/jobs` (a run is a job: tried again up to five times, going on after
the last finished step; a schedule is a chain of jobs, one per time). With
`@bitakit/integrations` in the app, each connected service's events start workflows and each of
its actions is a step; without it, they are simply not offered.

Workflows are stored in the format of KnightCMS's visual workflows (blocks, links by way out,
groups, `values.inputBindings`): its stored workflows can move here without a data move.

## Set it up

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
  async run({ settings, ownerId, key, signal, services }) {
    // `key` is the same each time this step of this run is tried: use it against doing twice.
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
  60 seconds; its result at most 256 KB. Result fields named like a secret (`token`, `apiKey`,
  `password`, …) are kept as `[hidden]`, in the history and for later steps.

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
built-in starts are `workflows.manual` and `workflows.schedule` (`cron`, `timezone`).

## Values from the run

A step's field may hold `{{…}}` references. The start's data is read by its names: an
integration's event gives `{{type}}`, `{{id}}` and its facts as `{{data.amount}}`; "Run now"
gives `{{startedBy.name}}`; a schedule `{{slot}}` (the time it ran for). Besides:
`{{steps.<step>.<field>}}` (an earlier step's result), `{{run.id}}`, `{{run.startedAt}}`,
`{{workflow.id}}`. One reference keeps its kind (a number stays a number); text around references
makes a text. A missing value fails the step; it never guesses.

## What people see

- `/workflows`: the organization's workflows with their start, state (Draft, On, Off, On ·
  changes not published) and last run; "New workflow" asks for a name and what starts it.
- `/workflows/<id>`: the steps as a path from the start; a condition's ways as lanes side by side
  (stacked on a phone). Every path ends with "Add step"; a step's … menu adds a step after it or
  removes it (a condition with its lanes, after asking). Each change is saved as the draft at
  once; Publish checks it and makes it the version that runs. Run now (a workflow started by
  hand), … for its name and description, Turn off/on and Delete.
- Runs: the latest runs, checked again every few seconds while one is unfinished; a run's panel
  shows the data it started with and each step's values, result and way. Stop run ends an
  unfinished run after its current step.

Both screens are replaceable parts: a file `src/ui/slots/workflows.list.tsx` (the list) or
`src/ui/slots/workflows.editor.tsx` (the editor, `payload: { id }`) in the app or another plugin
draws instead. `npx bitakit slots` shows who draws each part.

## Code

```ts
const engine = getService(services, workflows);
engine.catalog(); // the starts and steps this app offers
await engine.start(ctx, { id }); // "Run now" for a published workflow that starts by hand
```

The path helpers the screens use are exported too: `insertStep`, `removeStep`, `withValues`,
`formValues`, `blockValues`, `bindingFromText`.

## Operations

All need `workflows: manage` and an active organization: `workflows.catalog`, `workflows.list`,
`workflows.get`, `workflows.create({ name, description?, trigger })`,
`workflows.save({ id, expectedVersion, name?, description?, graph? })`,
`workflows.publish({ id, expectedVersion })`, `workflows.switch({ id, enabled, expectedVersion })`,
`workflows.remove({ id, expectedVersion })`, `workflows.start({ id })`,
`workflows.runs({ workflowId, before? })`, `workflows.run({ id })`, `workflows.cancel({ id })`.

Refusals carry a `reason`: `WORKFLOW_CHANGED` (someone changed it meanwhile), `WORKFLOW_GRAPH`
(the steps cannot be stored like this), `WORKFLOW_NOT_READY` (with `issues`, each `path` naming
the step and field), `WORKFLOW_NOT_PUBLISHED`, `WORKFLOW_NOT_MANUAL`, `WORKFLOW_OFF`.

## Limits

- 100 steps per workflow, 200 steps per run; the data that starts a run at most 100,000
  characters.
- No waiting steps and no loops: a run walks forward once.
- Runs are kept until their workflow is deleted.
- The words are English; the screens' texts have translation keys (`workflows.*`).
