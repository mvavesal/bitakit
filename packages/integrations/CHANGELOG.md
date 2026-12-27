# @bitakit/integrations

## 0.3.6

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.5

### Patch Changes

- 1d090c7: Expose the active editor's identity, selection, revision and supported operations through Canvas. Connect the email editor when Canvas is installed and bundle guidance for visual editing and workflow integrations.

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
