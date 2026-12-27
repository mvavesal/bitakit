# @bitakit/plans

## 0.3.4

### Patch Changes

- 768b5bf: The guide and the marketplace page name `npx bitakit setup`; the setup steps are only what a person has to do.

## 0.3.3

### Patch Changes

- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- bd09053: `@bitakit/billing` is new: what an organization pays for. Plans of `@bitakit/plans` sold through a
  payment provider's hosted pages, things bought once (file kind `billing-items`), and the plan that
  follows only from the provider's signed notifications (`billingWebhook` in
  `@bitakit/billing/webhook`). Three tables, each the organization's own. Settings › Organization ›
  Plan and billing shows the plan, the offers at the provider's prices and Manage billing.

  `@bitakit/billing-stripe` is new: Stripe as billing's provider (Checkout, customer portal, signed
  webhooks), without the Stripe SDK; keys from `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

  `@bitakit/plans`: a plan names its prices (`prices: { month, year }`, one plan per price),
  `addAssignment` adds a place an organization's plan comes from (after the set's own
  `organizations`), and `viewOf(plan)` shows any plan as people see it.

- 16c6d22: New package `@bitakit/plans`: which plan an organization is on and what that plan says about a
  feature. Plans are data (`planSetSchema`), set in the app's configuration or stored by an admin
  app; plugins declare features as files (`server/contributions/plan-features/<id>.ts`,
  `definePlanFeature`) and ask `value` / `allows`. Operation `plans.current` for members, admin
  operations `plans.admin.state` and `plans.admin.save`.
