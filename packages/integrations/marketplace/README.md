# Integrations

Connect an organization to the services it works with: payments, shipping, a team chat, bookkeeping. Each connection keeps its settings and sealed keys, receives the service's signed requests as events, and offers the service's actions to workflows.

![Connected services and one not connected yet](screenshots/01-connections-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/settings/integrations` |
| Services | `integrations.manage` |
| Events | `integrations.received` |
| Agent skills | `bitakit-workflow-integrations` — Find and test workflow integrations, incoming webhooks, Stripe payment events and transactional email steps with BitaKit or KnightCMS. |
| Server operations | `integrations.connect` (integrations: manage), `integrations.disconnect` (integrations: manage), `integrations.overview` (integrations: manage), `integrations.pause` (integrations: manage), `integrations.receive` (user), `integrations.resume` (integrations: manage) |

<!-- END:bitakit-provides -->

## How to use it

1. Open **Settings › Integrations** as an owner or admin.
2. Open a service, enter its settings and keys, and connect it.
3. Enter the connection's address at the service, where it sends its events.
4. Pause a connection to stop its requests and actions for a while, or disconnect it.

![Connecting a service: its settings, its keys and the steps it adds to workflows](screenshots/05-connect-laptop.png)

## Permissions

- `integrations` (manage): connect, pause and disconnect services and see their events.

## Extend it

An integration is a file, `server/contributions/integrations/<name>.ts`: its settings, how a request is verified, the events it sends and the actions it offers. Workflows starts on its events and runs its actions as steps.

## Good to know

- A request that is not signed by the service is refused and starts nothing; a paused connection answers and drops its requests.
- Every organization's connections, keys and events are its own. Each connection has an address of its own for the service's requests, `/api/integrations/<key>`.
- Secret keys are kept sealed and never shown again. In development the app makes the key that seals them; a live server needs one in `BITAKIT_SECRETS_KEY`.
