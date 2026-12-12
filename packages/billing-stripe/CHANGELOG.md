# @bitakit/billing-stripe

## 0.3.4

### Patch Changes

- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.
- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).

## 0.3.3

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.2

### Patch Changes

- 2302c06: When the payment provider refuses a request (a mistake in the payment setup, such as a missing tax
  code), people are told that trying again will not help (`BILLING_REFUSED`, 409) instead of "The
  payment provider did not answer. Try again in a moment." A provider marks such an error with
  `refused: true`; Stripe's provider does for a 4xx answer that is no timeout, lock or rate limit.

  `@bitakit/billing` brings its screen's texts in English and German
  (`@bitakit/billing/locales/<language>.json`).

- d92ef53: Stripe accounts that sell through Managed Payments (on by default on new accounts) refused every
  payment page for a thing bought once: "the product tax code is missing". The app now says what it
  sells in `configOverrides['billing-stripe']`: `taxCode` (a Stripe product tax code such as
  `txcd_10103001`), and `managedPayments: false` to sell itself whatever the account's default.
  A payment counts at Stripe's subtotal, the price of what was bought, so tax Stripe adds on top or a
  discount no longer makes billing drop a paid purchase. When Stripe refuses a call, the server log
  names Stripe's code, the field, the request id and its words (never a key); before it said only
  "Stripe answered 400 (invalid_request_error)".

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
