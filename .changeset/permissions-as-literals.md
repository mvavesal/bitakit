---
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
'@bitakit/billing': patch
'@bitakit/email-designer': patch
'@bitakit/integrations': patch
'@bitakit/workflows': patch
'@bitakit/audit': patch
'@bitakit/files': patch
'@bitakit/server-settings': patch
'@bitakit/webhooks': patch
'@bitakit/usage': patch
---

Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
