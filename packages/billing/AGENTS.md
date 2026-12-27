# @bitakit/billing consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## Agent skill

Use `npx bitakit init --update-agent-files` to copy the bundled `bitakit-billing` skill into your project's agent folders. Connect BitaKit billing, plans and a payment provider, or diagnose checkout and subscription state in @bitakit/billing.

## What it is for

What an organization pays for. The organization is the customer: it subscribes to a plan of
`@bitakit/plans` and buys things once (credit packs). Paying, the card, invoices and cancelling
happen on the payment provider's own hosted pages; the app never sees a card. The plan changes
only when the provider's signed notification says so, never when the browser comes back.

It needs `@bitakit/data` (three tables, each the organization's own: `BillingCustomer`,
`BillingSubscription`, `BillingPurchase`), `@bitakit/plans`, and a provider package:
`@bitakit/billing-stripe`. Without a provider or without its keys, the section shows the plan
only and nothing can be bought.

## Set it up

`npx bitakit setup @bitakit/billing` writes `server.publish`, the roles and the route below;
setting a provider's package up does it too, and an app created with the package has them. The
plans and their prices are the app's own.

```ts
// bitakit.config.ts
export default defineBitaKit({
  server: { publish: ['billing.*', 'plans.*'] },
  configOverrides: {
    plans: {
      set: {
        default: 'free',
        plans: [
          { id: 'free', name: 'Free', features: { notes: 3 } },
          {
            id: 'team',
            name: 'Team',
            features: { notes: 0 },
            prices: { month: 'price_…', year: 'price_…' },
          },
        ],
      },
    },
  },
});
```

```ts
// src/roles.ts: who sees the plan, who pays and changes it
owner: { billing: ['read', 'manage'] },
admin: { billing: ['read'] },
```

```ts
// src/app/api/billing/webhook/route.ts: the provider's notifications
import { billingWebhook } from '@bitakit/billing/webhook';
import { server } from '@/bitakit.gen.server';

export const { POST } = billingWebhook(server);
```

Pages people come back to are built from the app's address: `BETTER_AUTH_URL`, or
`configOverrides.billing.address`. The section is `/settings/billing`
(`configOverrides.billing.page` to change it).

## What people see

Settings › Organization › Plan and billing: the plan in force with its state (renews on, ends on,
payment failed), the plans on offer at the provider's prices (monthly or yearly), Upgrade, and
Manage billing for the provider's own page. A plan without prices but with `contact` shows Contact
us; a `custom` plan is never offered. With a subscription running, a change of plan happens on the
provider's page.

Texts have keys (`billing.*`): English and German come with the package
(`@bitakit/billing/locales/<language>.json`), the code has English. Add the language's file to
the app's translations. What the server answers (a refusal's sentence) stays English.

## The rules

- A subscription that runs, is on trial or whose payment failed (`past_due`, while the provider
  tries again) keeps its plan. Unpaid, paused or ended: the default plan.
- The plan is the one the subscription's price belongs to. A price no plan names (changed by hand
  at the provider) keeps the plan it had.
- A plan an admin set for an organization (`organizations` in the plan set) wins over what it pays
  for.
- One subscription per organization: checkout is refused while one exists
  (`BILLING_ALREADY_SUBSCRIBED`); changes go through Manage billing.

## Things bought once

A plugin declares what can be bought, one file each:

```ts
// server/contributions/billing-items/credits-500.ts
import { defineBillingItem } from '@bitakit/billing';

export default defineBillingItem({ name: '500 AI credits', amount: 1000, currency: 'eur', max: 5 });
```

The id is `<plugin>.<file>` (`ai.credits-500`); purchases keep it, so it never changes. People
start with the operation `billing.buy({ item, quantity?, path? })` (`path`: the app's page to come
back to). A payment is recorded once, and only at the item's price times the quantity. The plugin
reads the record:

```ts
const store = getService(services, billingStore);
await store.purchases(organizationId, 'ai.credits-500');
store.onPurchase((purchase) => grant(purchase.id, purchase.quantity)); // may run twice: key by id
```

## Operations

- `billing.state` (`billing: read`): plan, subscription, offers with prices, whether the person
  may manage.
- `billing.checkout({ plan, interval })`, `billing.portal()`, `billing.buy({ item, quantity?,
path? })` (`billing: manage`): each answers `{ url }` of the provider's page.
- `billing.webhook`: private; only the route above runs it, as the system caller
  `billing.webhook`.

Refusals carry a `reason`: `BILLING_OFF`, `BILLING_NO_PRICE`, `BILLING_ALREADY_SUBSCRIBED`,
`BILLING_NO_CUSTOMER`, `BILLING_UNKNOWN_ITEM`, `BILLING_PROVIDER`, `BILLING_REFUSED`,
`BILLING_SIGNATURE`, `BILLING_NO_ADDRESS`. `BILLING_PROVIDER` (503): the provider did not answer, trying
again may help. `BILLING_REFUSED` (409): the provider refused the request (its error carries
`refused: true`), a mistake in the payment setup; the server log says why.

## Another provider

Provide the contract `billingProvider` from a server service
(`defineService(create, { provides: billingProvider })`): `ready`, `createCustomer`,
`subscriptionPage`, `paymentPage`, `portalPage`, `prices`, `notification`. No method may be called
`subscribe`: BitaKit observes a service with one as a store.

## Limits

- One provider at a time; no invoices, taxes, coupons or prorations of its own (the provider's
  pages do them).
- No pay per use and no price per member yet.
- Prices are read from the provider and kept ten minutes.
- The words are English; a screen's texts have translation keys (`billing.*`).
