---
name: bitakit-billing
description: 'Connect BitaKit billing, plans and a payment provider, or diagnose checkout and subscription state in @bitakit/billing.'
---

# BitaKit billing integration

Read the installed `@bitakit/billing/AGENTS.md` and provider guide. Distinguish plan entitlements (`@bitakit/plans`), billing state and the provider that hosts checkout. Search the marketplace's `payment-providers` category for a compatible provider. A workflow connector alone cannot handle checkout.

- Check organization identity, data models, plan IDs and prices, `billing.*` and `plans.*` operations, and role permissions. The plan can display without a ready payment provider.
- Check which server service provides `billingProvider`. Use one configured provider and its existing hosted page operations. Keep credentials server-side and out of logs.
- Test with the project's fixtures or provider test mode. Verify the signed notification updates the intended organization, repeat delivery is idempotent and a redirect alone grants nothing. Key purchase fulfillment by purchase ID.
- Report missing setup and unverified behavior. Do not start a live payment or change an active subscription without explicit authorization.
