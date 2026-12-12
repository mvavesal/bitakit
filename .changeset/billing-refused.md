---
'@bitakit/billing': patch
'@bitakit/billing-stripe': patch
---

When the payment provider refuses a request (a mistake in the payment setup, such as a missing tax
code), people are told that trying again will not help (`BILLING_REFUSED`, 409) instead of "The
payment provider did not answer. Try again in a moment." A provider marks such an error with
`refused: true`; Stripe's provider does for a 4xx answer that is no timeout, lock or rate limit.
