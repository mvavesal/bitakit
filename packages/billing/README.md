# @bitakit/billing

What an organization pays for: plans of `@bitakit/plans` sold through a payment provider's hosted
pages, things bought once, and the plan that follows from the provider's signed notifications.

```ts
// src/app/api/billing/webhook/route.ts
export const { POST } = billingWebhook(server);
```

Settings › Organization › Plan and billing shows the plan, the offers and Manage billing. Install a
provider with it: `@bitakit/billing-stripe`. See `AGENTS.md`.
