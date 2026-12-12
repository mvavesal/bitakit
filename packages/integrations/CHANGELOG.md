# @bitakit/integrations

## 0.3.3

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.2

### Patch Changes

- b974001: A connection's secrets are sealed for the row's owner, so they open again in an app whose owner is not the organization. The address may name the owner (`path: '/hooks/{owner}'`), `receive` takes that owner, and `integrations.received` carries `ownerId`. `onReceived(keeper)` is for code that must not miss an event: the publishing job waits for it and tries again when it fails.

## 0.3.1

### Patch Changes

- 49fcc49: One way to turn a zod object into the fields of a form. `describeFields(schema)` in `@bitakit/core`
  reads each key's kind (text, long text, number, switch, choice), label, description, placeholder,
  choices, default and whether it is secret or optional from the schema and its `.meta()`;
  `readableName(key)` gives a label for a key without one (`webhookSecret` → "Webhook secret",
  `apiKey` → "API key"). `DescribedFields` in `@bitakit/ui/components` draws those fields with the
  shared field parts. Integrations use both: the keys of a service and each action's input fields
  (`registry()` now carries `fields` per action).
- a6af213: `@bitakit/integrations` is new: an organization's connections to outside services. An integration
  is one file of any plugin (`server/contributions/integrations/<name>.ts`, `defineIntegration`):
  the fields a connection needs (zod, secret fields sealed with `@bitakit/secrets` and never
  answered again), the signed requests the service sends (checked by the integration's `verify`,
  counted once by the service's id, published as the event `integrations.received` by a job in the
  same transaction) and the actions it offers to workflows (`run`). Two tables, each the
  organization's own. The route is `integrationsWebhook` in `@bitakit/integrations/webhook`.
  Settings › Organization › Integrations connects, pauses and disconnects.
