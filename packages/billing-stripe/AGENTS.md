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
6. Tax, when the Stripe account works it out (Managed Payments, where Stripe sells as the merchant
   of record, is on by default on new accounts): say what kind of thing the app sells once.

   ```ts
   // bitakit.config.ts
   configOverrides: {
     'billing-stripe': {
       // Stripe's product tax code for things bought once (credit packs): software as a service.
       taxCode: 'txcd_10103001',
       // Only to sell yourself where the Stripe account's default is Managed Payments:
       // managedPayments: false,
     },
   },
   ```

   Without a tax code such an account refuses the payment page ("the product tax code is
   missing"). A plan's product carries its tax code at Stripe. Which code fits, and whether Stripe
   or you are the seller, is a tax decision: Stripe lists the codes under "Product tax codes".

## How it works

- A subscription's notification is answered by asking Stripe for the subscription again, so the
  order and repetition of events never matter.
- Checkout carries the organization, the person and the plan in the metadata of the session and
  of the subscription.
- A webhook is accepted only with a valid `Stripe-Signature` of at most five minutes.
- A payment counts at the price of what was bought (Stripe's subtotal). Tax Stripe adds on top and
  a discount change the total the buyer pays, not what billing records and checks.
- When Stripe refuses a call, the server log says why: Stripe's error type and code, the field,
  the request id (find it in Stripe's dashboard under Developers › Logs) and Stripe's words, with
  anything like a key taken out. The person only reads that the provider did not answer.
- `STRIPE_API_URL` points the calls at a stand-in on this computer (stripe-mock, tests); any other
  address is ignored.

## The Stripe calls

For server code that needs one directly (`@bitakit/billing-stripe`): `stripeConfig(env, prefix?)`,
`createCustomer`, `subscriptionCheckout`, `paymentCheckout`, `portalSession`, `getSubscription`,
`getPrice`, `signedByStripe`, `stripeSignature` (tests), `paidSession`, `eventOf`. Every call takes
the config first; `prefix` reads other variables (`AI_CREDITS_STRIPE` → `AI_CREDITS_STRIPE_SECRET_KEY`).

## Limits

- Tax only as above (a tax code for things bought once, Managed Payments on or off). Stripe Tax
  outside Managed Payments, coupons and trials are not set up from the app: configure them at
  Stripe.
- A refunded or disputed payment takes nothing back: what was bought stays granted.
- One Stripe account per app.
