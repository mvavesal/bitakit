---
'@bitakit/core': patch
---

A schema that answers later no longer leaves a rejection without a handler where its answer is needed at once (an Action's presentation and start, a slot's payload). The promise of that first call is dropped because the caller then awaits `validate`; when it rejected, nobody handled it, which ends a Node process that has no listener for it. A `parse` function that returns a promise is now awaited like a Standard Schema that answers later: its promise was taken as the parsed value.
