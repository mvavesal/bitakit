---
'@bitakit/billing-stripe': patch
---

Stripe accounts that sell through Managed Payments (on by default on new accounts) refused every
payment page for a thing bought once: "the product tax code is missing". The app now says what it
sells in `configOverrides['billing-stripe']`: `taxCode` (a Stripe product tax code such as
`txcd_10103001`), and `managedPayments: false` to sell itself whatever the account's default.
A payment counts at Stripe's subtotal, the price of what was bought, so tax Stripe adds on top or a
discount no longer makes billing drop a paid purchase. When Stripe refuses a call, the server log
names Stripe's code, the field, the request id and its words (never a key); before it said only
"Stripe answered 400 (invalid_request_error)".
