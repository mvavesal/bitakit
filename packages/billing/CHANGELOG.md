# @bitakit/billing

## 0.3.6

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.5

### Patch Changes

- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.

## 0.3.4

### Patch Changes

- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.
- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 1ac1cc6: A plan's numbers on the plan and billing page are written in the reader's language ("AI credits: 10,000", not "10000").
- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.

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
