# @bitakit/webhooks consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

An organization has the app's events sent to its own addresses: signed, tried again when the
receiver fails, and recorded. Webhooks and what was sent live in the plugin's own tables
(`Webhook`, `WebhookDelivery`). The plugin an event is about says which events it offers.

## Composition

Install the package beside `@bitakit/data`, `@bitakit/jobs` (each delivery is a job) and
`@bitakit/secrets` (signing secrets are kept sealed). Discovery installs the plugin (ID
`webhooks`) from the package metadata and with it the file kind `webhook-events`. Run
`npx bitakit setup @bitakit/webhooks` and `npx bitakit-data migrate` after installing it. The setup
(an app created with the package has it) adds the app's secret box
(`src/server/services/secrets.ts`), grants the permission `webhooks: ['manage']` to owner and
admin in `src/roles.ts` and lets the browser call the operations
(`server: { publish: ['webhooks.*'] }` in `bitakit.config.ts`).

## An event is a file

`server/contributions/webhook-events/<name>.ts` in a plugin, default export
`defineWebhookEvent`. Its name is `<plugin>.<file>` (`notes.shared`).

```ts
import { defineWebhookEvent } from '@bitakit/webhooks';

export default defineWebhookEvent({
  label: 'A note was shared',
  on: { operation: 'notes.share' }, // or { event: 'notes.shared' }
  build: ({ input, result, ctx }) =>
    ctx?.organization
      ? { organizationId: ctx.organization.id, data: { id: result.id, title: input.title } }
      : null,
});
```

- `build` answers the public data of the event, or `null`. It is a contract with the outside:
  ids, names and states the receiver may know. Never a secret, never a whole row. At most
  256 KB.
- A file that throws is logged by its name; the operation it watched is never undone.
- Code may send without a file: `getService(services, webhooks).emit(organizationId, event, data)`.

## What a receiver gets

A POST with the JSON body `{ id, event, createdAt, organizationId, data }` and the headers
`x-webhook-event`, `x-webhook-delivery` (the same on every try: tell a repeat by it),
`x-webhook-timestamp` (Unix seconds) and `x-webhook-signature`: `v1=` + hex HMAC-SHA256 of
`<timestamp>.<raw body>` with the webhook's secret. `verifySignature` from
`@bitakit/webhooks/delivery` is what a receiver does. Success is a 2xx answer within 10
seconds; redirects are not followed. A failed delivery is tried again 8 times over about a day.

## Managing

Operations, behind the permission: `webhooks.list` (with the events the app offers),
`webhooks.create` and `webhooks.renew-secret` (answer the secret this one time),
`webhooks.update`, `webhooks.remove`, `webhooks.test` (sends `ping` now),
`webhooks.deliveries`, `webhooks.resend`. A refused request answers a readable message and a
`reason` (`WEBHOOK_TARGET`, `WEBHOOK_INVALID`, `WEBHOOK_LIMIT`, `WEBHOOK_NOT_FOUND`).

## Where a webhook may send to

`https` only, never a private, local or otherwise special address, checked when the webhook is
saved and again inside every connection (no DNS rebinding). Outside production `http` to
`localhost` is allowed too. `@bitakit/webhooks/delivery` exports the guard and the bounded POST
(`checkTarget`, `guardedLookup`, `deliver`) for any other call to an address a customer typed.

## Settings

`configOverrides: { webhooks: { … } }` in `bitakit.config.ts`:

| Setting         | Default              | Meaning                            |
| --------------- | -------------------- | ---------------------------------- |
| `headerPrefix`  | `x-webhook`          | The start of the four header names |
| `userAgent`     | `BitaKit-Webhooks/1` | The user agent of a delivery       |
| `timeoutMs`     | `10000`              | Time limit of one delivery         |
| `allowLoopback` | outside production   | Allow `http` to localhost          |

## Limits

- This package has no screen yet. The operations are what a screen would call.
- An organization has up to 20 webhooks. `cleanup(days)` removes deliveries older than 30
  days; nothing calls it by itself.
- An event is sent after its operation succeeded, not in its transaction: a crash in between
  loses that event. Code that must not lose it calls `emit` itself from a job.
