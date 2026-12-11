# @bitakit/billing

## 0.3.1

### Patch Changes

- 3992c8f: `@bitakit/ai` is new: the app's connection to AI models (OpenRouter or OpenAI-compatible) and one
  place every model call goes through – gates before it, one record of its tokens after it (table
  `AiCall`). Settings › Organization › AI: the models the organization offers and its default, and
  usage per day, person, model and place.

  `@bitakit/ai-credits` is new: one balance per organization that model calls use up (append-only
  ledger `AiCredit`), monthly limits per person and place (`AiCreditLimit`), packs sold through
  `@bitakit/billing`, notes to owners and admins when credits run low or out (`@bitakit/inbox`), and
  the plan feature `ai-credits` (`@bitakit/plans`). Price, allow and level are chains other plugins
  wrap. Settings › Organization › AI credits.

  `@bitakit/ui`: `Progress` takes a `tone`; new `BarChart` and `StatTiles`.

  `@bitakit/billing`: `ready()` says whether payments are set up; the package ships `styles.css`
  so its screens' classes are generated in any app.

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
