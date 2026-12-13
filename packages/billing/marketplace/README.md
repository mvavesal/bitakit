# Billing

What an organization pays for: plans sold through a payment provider's own pages, things bought once, and the plan that follows from the provider's signed notifications. Owners see the current plan, when it renews and what the other plans cost, monthly or yearly.

![The current plan and the plans to change to](screenshots/01-plan-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/settings/billing` |
| Services | `billing.account` |
| Agent skills | `bitakit-billing` — Connect BitaKit billing, plans and a payment provider, or diagnose checkout and subscription state in @bitakit/billing. |
| Server operations | `billing.buy` (billing: manage), `billing.change` (billing: manage), `billing.checkout` (billing: manage), `billing.confirm` (organization), `billing.portal` (billing: manage), `billing.state` (billing: read), `billing.webhook` (user) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations and the plans' in `bitakit.config.ts` (`server: { publish: ['billing.*', 'plans.*'] }`), and add the route for the provider's notifications, `src/app/api/billing/webhook/route.ts` with `export const { POST } = billingWebhook(server);`. Billing takes no payments itself: add a payment provider plugin, for example `@bitakit/billing-stripe`, and give the plans their provider prices in the plans' options. Set `BETTER_AUTH_URL` to the app's address, because the provider's pages send people back there. The provider's notifications reach the app at `/api/billing/webhook`; the plan changes only from a signed notification, never from the browser.

## How to use it

1. Open **Settings › Plan and billing** as an owner.
2. See the current plan, its state and when it renews.
3. Choose **Monthly** or **Yearly** and pick another plan; payment happens on the provider's page.
4. Back in the app, the new plan shows as soon as the provider confirms it.
5. **Manage billing** opens the provider's own page for invoices, payment methods and cancelling.

![The same plans paid yearly](screenshots/05-yearly-laptop.png)

## Permissions

- `billing` (read): see the plan and its state.
- `billing` (manage): change the plan and open the provider's billing page.

## Good to know

- The plans and their features come from `@bitakit/plans`; a feature such as AI credits shows on every plan card.
- A plan's numbers and prices are written in the reader's language.
