---
'@bitakit/billing': patch
'@bitakit/billing-stripe': patch
'@bitakit/plans': patch
---

`@bitakit/billing` is new: what an organization pays for. Plans of `@bitakit/plans` sold through a
payment provider's hosted pages, things bought once (file kind `billing-items`), and the plan that
follows only from the provider's signed notifications (`billingWebhook` in
`@bitakit/billing/webhook`). Three tables, each the organization's own. Settings › Organization ›
Plan and billing shows the plan, the offers at the provider's prices and Manage billing.

`@bitakit/billing-stripe` is new: Stripe as billing's provider (Checkout, customer portal, signed
webhooks), without the Stripe SDK; keys from `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

`@bitakit/plans`: a plan names its prices (`prices: { month, year }`, one plan per price),
`addAssignment` adds a place an organization's plan comes from (after the set's own
`organizations`), and `viewOf(plan)` shows any plan as people see it.
