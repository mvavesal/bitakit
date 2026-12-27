# @bitakit/webhooks

## 0.3.4

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.3

### Patch Changes

- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.
- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).
- 7edf00c: A new webhook's secret is sealed for the row's owner, which the app's database decides (`defineDatabase(…, { owner })`, e.g. a workspace), no longer for the request's organization. Deliveries open the secret with that owner, so in an app that groups rows by something other than the organization they no longer fail with the secret error.

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- 16c6d22: New package `@bitakit/webhooks`: an organization has the app's events sent to its own
  addresses. Webhooks and deliveries live in the plugin's own tables; plugins offer events as
  files (`server/contributions/webhook-events/<name>.ts`, `defineWebhookEvent`); each delivery is a
  job of `@bitakit/jobs`, signed with the webhook's sealed secret and sent only to public `https`
  addresses. Operations `webhooks.*` behind the permission `webhooks: ['manage']`.
  `@bitakit/webhooks/delivery` exports signing, the address guard and the bounded POST. No screen
  yet.

  `@bitakit/secrets`: the secret box's service key is `secret-box` (was `secrets.box`). With the
  old key an app that had `src/server/services/secrets.ts`, as the guide says, did not start.
