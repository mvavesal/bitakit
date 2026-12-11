---
'@bitakit/workflows': patch
---

Workflows can be tried before publishing (`workflows.try`) and replayed (`workflows.replay`) as test runs, in which steps get `test: true` and show what they would do; a published graph with `executionMode: 'test'` runs as tests. Reusable flows (graph kind `component`) run through the built-in steps `workflows.call` and `workflows.for-each`, pinned when a run starts; each published version is kept (`WorkflowVersion`, `workflows.versions`, `workflows.uses`). Runs record their mode, whom they act for (`actorId`, also given to steps), the calling run and the replayed run. The schedule takes a single moment and every N units besides a cron, with a start and an end. A run of its own that ends emits `workflows.finished`. A step's result may be 2 MB. A start by hand takes data.
