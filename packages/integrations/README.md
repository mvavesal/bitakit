# @bitakit/integrations

An organization's connections to outside services. A plugin declares an integration in one file:
the fields a connection needs (secret ones are kept sealed), the signed requests the service sends
(they become the event `integrations.received`, each counted once) and the actions it offers to
workflows.

`npx bitakit setup @bitakit/integrations` writes the app's part: the published operations, who may
connect, the secret box for secret fields (`src/server/services/secrets.ts`) and the route for the
services' requests:

```ts
// src/app/api/integrations/[hook]/route.ts
export const { POST } = integrationsWebhook(server);
```

Settings › Organization › Integrations connects, pauses and disconnects. See `AGENTS.md`.
