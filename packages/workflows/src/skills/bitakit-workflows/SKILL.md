---
name: bitakit-workflows
description: 'Set up or debug BitaKit workflow automation, triggers, reusable flows and test runs with @bitakit/workflows.'
---

# BitaKit workflows

Read the installed `@bitakit/workflows/AGENTS.md` for graph formats, roles and operation signatures. Identify which UI owns the request. KnightCMS has a separate visual workflow plugin and workspace permissions. In that product check Integrations and the workspace switches before changing the underlying engine.

- Inspect `@bitakit/data` and `@bitakit/jobs`, the worker and the host's published operations. Check the workflow catalog for available triggers and steps. Connected actions depend on `@bitakit/integrations`.
- With Canvas installed, inspect `canvas.session` on the Steps tab. Match the document ID, version and selected block before using the named graph helpers. Step inputs and run data stay in the workflow service.
- Load the current draft with `workflows.get` and preserve `expectedVersion` on save. Reusable components have named inputs and no trigger. Check pinned revisions before changing shared behavior.
- Use `workflows.try` with sample inputs. Confirm each custom effect respects the test flag before running it. Inspect the recorded step inputs, outputs and branch. Use `workflows.replay` to reproduce a completed run with its original data.
- Keep external side effects idempotent across job retries. Publishing or enabling a live trigger requires user authorization. Report the draft version and tested path.
