---
'@bitakit/core': patch
'@bitakit/ui': patch
'@bitakit/integrations': patch
---

One way to turn a zod object into the fields of a form. `describeFields(schema)` in `@bitakit/core`
reads each key's kind (text, long text, number, switch, choice), label, description, placeholder,
choices, default and whether it is secret or optional from the schema and its `.meta()`;
`readableName(key)` gives a label for a key without one (`webhookSecret` → "Webhook secret",
`apiKey` → "API key"). `DescribedFields` in `@bitakit/ui/components` draws those fields with the
shared field parts. Integrations use both: the keys of a service and each action's input fields
(`registry()` now carries `fields` per action).
