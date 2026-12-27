# @bitakit/integrations consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## Agent skill

Use `npx bitakit init --update-agent-files` for `bitakit-workflow-integrations`. Inspect the host's available actions and connections before choosing a workflow step. KnightCMS supplies Stripe events, incoming webhooks and a Send email step. The general integration package supplies the connection mechanism.

## What it is for

The services an organization connects to: a payment provider, a chat app, a CRM. Each
integration is one file of any plugin. An organization connects it with its own keys; the
service's signed requests become the app's event `integrations.received`; workflows (and code)
run the integration's actions with the organization's keys.

It needs `@bitakit/data` (two tables, each the organization's own: `IntegrationConnection`,
`IntegrationEvent`), `@bitakit/jobs` (an event is published by a job, so an answered request is
never lost) and `@bitakit/secrets` for secret fields (without it, only integrations without
secrets can be connected).

## Set it up

`npx bitakit setup @bitakit/integrations` writes all of this and the app's secret box
(`src/server/services/secrets.ts` with `@bitakit/secrets`); an app created with the package has
it.

```ts
// bitakit.config.ts
export default defineBitaKit({ server: { publish: ['integrations.*'] } });
```

```ts
// src/roles.ts: who connects, pauses and disconnects
owner: { integrations: ['manage'] },
admin: { integrations: ['manage'] },
```

```ts
// src/app/api/integrations/[hook]/route.ts: the services' requests
import { integrationsWebhook } from '@bitakit/integrations/webhook';
import { server } from '@/bitakit.gen.server';

export const { POST } = integrationsWebhook(server);
```

The route's folder is `configOverrides.integrations.path` (default `/api/integrations`): the panel
shows each connection's address from it.

An app that keeps each owner's rows in a place of its own (`@bitakit/data`: KnightCMS keeps a
schema per workspace) puts the owner into the address: `path: '/hooks/{owner}'` gives
`/hooks/<owner>/<key>`. Its own route opens that owner's place and calls
`getService(services, integrations).receive({ owner, hook, body, headers })`; a key of another
owner is not found.

## An integration

```ts
// server/contributions/integrations/stripe.ts (the id is the file name and never changes)
import { defineIntegration } from '@bitakit/integrations';
import { z } from 'zod';

export default defineIntegration({
  label: 'Stripe',
  description: 'Payments: paid invoices start workflows; workflows create payment links.',
  settings: z.object({
    apiKey: z.string().startsWith('sk_').meta({ title: 'Secret key', secret: true }),
    signingSecret: z.string().startsWith('whsec_').meta({ title: 'Signing secret', secret: true }),
  }),
  inbound: {
    events: { 'invoice.paid': 'Invoice paid' },
    verify({ headers, body }, { secrets, crypto, now }) {
      // Check the service's signature with crypto.hmacSha256Hex and crypto.safeEqual, then:
      const event = JSON.parse(body);
      return {
        ok: true,
        id: event.id,
        type: event.type,
        data: { amount: event.data.object.amount_paid },
      };
    },
  },
  actions: {
    'payment-link': {
      label: 'Create a payment link',
      input: z.object({ price: z.string() }),
      run: async ({ secrets, input, signal }) => ({ url: '…' }),
    },
  },
});
```

- `settings` is a zod object of strings. `.meta({ title, description, placeholder, secret })`
  shapes the form; secret fields are sealed together (`integrations:<owner>:<id>`, the row's owner) and
  never answered again; an empty secret field on save keeps its value.
- `verify` gets the body exactly as sent and the opened secrets. Answer `{ ok: false }` for a
  wrong signature (the route answers 401 and the service tries again). `data` keeps a few plain
  facts only (30 scalars, 500 characters each): never the whole object, never card data.
- An event type not in `events`, a paused connection or an id seen before is answered 200 and
  dropped.

## What people see

Settings › Organization › Integrations: every integration the app offers, with Connected, Paused
or Not connected. Its side panel has the fields, the address for its requests (copy), Active
(pause), the events it sends, the steps it offers to workflows, and Disconnect.

## Code

```ts
const connections = getService(services, integrations);
connections.registry(); // what the app offers: events and actions per integration
await connections.run(ownerId, 'stripe', 'payment-link', { price: 'price_…' }); // the organization's id, unless the app says otherwise
events.on('integrations.received', ({ ownerId, integration, type, data }) => …);
// Code that must not miss one: the job waits for it and tries again when it fails.
connections.onReceived(async (event) => { /* keep it; the same event may come twice */ });
```

## Operations

- `integrations.overview` (`integrations: manage`): what the app offers and the organization's
  connections; never a secret value.
- `integrations.connect({ integration, settings, expectedVersion? })`, `integrations.pause`,
  `integrations.resume`, `integrations.disconnect` (`{ integration, expectedVersion }`).
- `integrations.receive`: private; only the route above runs it, as the system caller
  `integrations.receive`.

Refusals carry a `reason`: `INTEGRATION_SETTINGS` (with `issues` per field), `INTEGRATION_CHANGED`
(someone changed it meanwhile), `NO_SECRETS`, `INTEGRATION_NOT_CONNECTED`, `INTEGRATION_PAUSED`.

## Limits

- One connection per organization and integration.
- No OAuth connections yet: keys are typed in.
- The words are English; the screen's texts have translation keys (`integrations.*`).
