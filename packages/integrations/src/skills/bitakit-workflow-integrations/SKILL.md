---
name: bitakit-workflow-integrations
description: 'Find and test workflow integrations, incoming webhooks, Stripe payment events and transactional email steps with BitaKit or KnightCMS.'
---

# Connect a workflow

1. Inspect the host's available workflow steps, triggers, connections and service permissions. The BitaKit engine discovers integration actions. Each host chooses which integrations to install.
2. In KnightCMS, enable Integrations before visual Workflows. Use the existing Stripe connection for checkout or invoice events. For general incoming events, use the signed incoming webhook. Keep secrets in the connection settings.
3. For email delivery in KnightCMS, use the existing Send email step. Check that the workspace has a sender, map the recipient and template variables, then run in test mode. Confirm the preview before enabling a real run. A BitaKit app without this step needs a host contribution and its own email service.
4. Distinguish Stripe event triggers from billing checkout, which uses the billing provider. Inspect the run and its step outputs before retrying. Never publish, charge or send on the strength of a preview.
