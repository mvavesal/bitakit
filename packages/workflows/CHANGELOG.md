# @bitakit/workflows

## 0.3.9

### Patch Changes

- 74155b2: A run that was interrupted goes on or ends:
  - A step the server stopped in the middle of runs again on the run's next try, as the guide says. Before, every further try failed while writing that step, and the run ended as "The run could not be finished". A step that must not happen twice (an email, a payment) says `once: true`: its run ends there and says that it may be done already. An integration's action is such a step.
  - A run that takes longer than a minute is no longer started by a second worker while the first one is still at it; runs that were fine ended as failed. This needs `@bitakit/jobs` 0.3.4.
  - A reusable flow's run no longer stays on "Running" after its caller: it goes on with the caller's next try when its values or the database did not answer, and it ends when the caller fails, is stopped or deleted, or takes longer than its step's time. Then no further step starts.
  - The last try ends the run also when the server stops during it.

## 0.3.8

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.7

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.

## 0.3.6

### Patch Changes

- 5459d06: Expose the open workflow draft and selected step to an optional Canvas session. Keep inputs and run data private.

## 0.3.5

### Patch Changes

- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.

## 0.3.4

### Patch Changes

- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.
- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.

## 0.3.3

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.2

### Patch Changes

- 7ae42bf: Workflows can be tried before publishing (`workflows.try`) and replayed (`workflows.replay`) as test runs, in which steps get `test: true` and show what they would do; a published graph with `executionMode: 'test'` runs as tests. Reusable flows (graph kind `component`) run through the built-in steps `workflows.call` and `workflows.for-each`, pinned when a run starts; each published version is kept (`WorkflowVersion`, `workflows.versions`, `workflows.uses`). Runs record their mode, whom they act for (`actorId`, also given to steps), the calling run and the replayed run. The schedule takes a single moment and every N units besides a cron, with a start and an end. A run of its own that ends emits `workflows.finished`. A step's result may be 2 MB. A start by hand takes data. The owner of a request is the one the app's database decides (`as(ctx)`), no longer always the organization. A workflow has an icon and a colour; a new one may start from given steps or empty. `searchRuns` pages a workflow's runs with their steps, filters and a count; `sweep` deletes old finished runs for an app's retention task. A trigger may `load` the data its runs start from only when a workflow starts from it; `dispatch(event, data)` gives an app event to the triggers awaited. An app may add its own values for references (`workflowSources`); a step gets its `sources`; a workflow's view names who published it. A step's ways may depend on its block's own values (a switch's cases). `create` takes an id the app chooses. An app may pause an owner's own starts (`workflowOwners`): events start nothing, schedules skip their slots. Runs get an index for the sweep (status, finished at).

  A page of runs (`searchRuns`) now carries each run's pinned graph, so a run list can show its steps on the graph they ran.

## 0.3.1

### Patch Changes

- 220eb39: `Table` gets `framed` for a list that stands on a page: the card frame, a muted header band,
  comfortable rows and padding inside the frame. Plain tables keep their outer columns in line with
  the text around them. The workflows, runs and emails lists use the framed look.
- 2443a26: `@bitakit/workflows` is new: an organization's workflows. A start (by hand, a schedule, an app
  event, an integration's event) and steps that run in order; a step with several ways out (the
  built-in condition) sends the run down one. Steps and starts are files of any plugin
  (`server/contributions/workflow-steps/<name>.ts`, `workflow-triggers/<name>.ts`). A draft is saved
  with each change and published as the version that runs; runs are jobs (five tries, going on after
  the last finished step), kept step by step with each step's values, result and way. Three tables,
  each the organization's own. `/workflows` lists them; `/workflows/<id>` edits the path, publishes,
  runs and shows the runs. Both screens are replaceable (`workflows.list`, `workflows.editor`).
