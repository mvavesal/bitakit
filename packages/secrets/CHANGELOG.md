# @bitakit/secrets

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

- Updated dependencies [5296324]
- Updated dependencies [49fcc49]
- Updated dependencies [2443a26]
  - @bitakit/core@0.3.10
