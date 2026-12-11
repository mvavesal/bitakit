# @bitakit/billing-stripe consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

Stripe as `@bitakit/billing`'s payment provider: Stripe Checkout to pay, the Stripe customer portal
to manage, and Stripe's signed webhooks. It calls Stripe's API directly, without the SDK.

## Set it up

1. Install it with `@bitakit/billing`; the provider is a server service, found by itself.
2. Environment (server only, never in the browser):
   - `STRIPE_SECRET_KEY`: `sk_…` or a restricted `rk_…` key.
   - `STRIPE_WEBHOOK_SECRET`: the endpoint's `whsec_…` secret.
     Without both, billing shows the plan only.
3. In Stripe: a product with a monthly and a yearly price per paid plan; put the price ids in the
   plan set (`prices: { month, year }`).
4. A webhook endpoint at `<app address>/api/billing/webhook` with the events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated` and
   `customer.subscription.deleted`.
5. The customer portal: turn on cancelling and, for changes of plan, "switch plans" with the same
   prices.

## How it works

- A subscription's notification is answered by asking Stripe for the subscription again, so the
  order and repetition of events never matter.
- Checkout carries the organization, the person and the plan in the metadata of the session and
  of the subscription.
- A webhook is accepted only with a valid `Stripe-Signature` of at most five minutes.
- `STRIPE_API_URL` points the calls at a stand-in on this computer (stripe-mock, tests); any other
  address is ignored.

## The Stripe calls

For server code that needs one directly (`@bitakit/billing-stripe`): `stripeConfig(env, prefix?)`,
`createCustomer`, `subscriptionCheckout`, `paymentCheckout`, `portalSession`, `getSubscription`,
`getPrice`, `signedByStripe`, `stripeSignature` (tests), `paidSession`, `eventOf`. Every call takes
the config first; `prefix` reads other variables (`AI_CREDITS_STRIPE` → `AI_CREDITS_STRIPE_SECRET_KEY`).

## Limits

- No Stripe Tax, coupons or trials set up from the app: configure them at Stripe.
- One Stripe account per app.
