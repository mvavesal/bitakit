---
'@bitakit/ai-assistant': patch
'@bitakit/ai-credits': patch
'@bitakit/billing': patch
'@bitakit/billing-stripe': patch
'@bitakit/email-designer': patch
'@bitakit/integrations': patch
'@bitakit/webhooks': patch
'@bitakit/workflows': patch
---

The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.
