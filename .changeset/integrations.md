---
'@bitakit/integrations': patch
---

`@bitakit/integrations` is new: an organization's connections to outside services. An integration
is one file of any plugin (`server/contributions/integrations/<name>.ts`, `defineIntegration`):
the fields a connection needs (zod, secret fields sealed with `@bitakit/secrets` and never
answered again), the signed requests the service sends (checked by the integration's `verify`,
counted once by the service's id, published as the event `integrations.received` by a job in the
same transaction) and the actions it offers to workflows (`run`). Two tables, each the
organization's own. The route is `integrationsWebhook` in `@bitakit/integrations/webhook`.
Settings › Organization › Integrations connects, pauses and disconnects.
