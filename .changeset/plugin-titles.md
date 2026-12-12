---
'@bitakit/ai': patch
'@bitakit/ai-assistant': patch
'@bitakit/ai-credits': patch
'@bitakit/app-preferences': patch
'@bitakit/audit': patch
'@bitakit/billing': patch
'@bitakit/billing-stripe': patch
'@bitakit/email-designer': patch
'@bitakit/files': patch
'@bitakit/inbox': patch
'@bitakit/integrations': patch
'@bitakit/jobs': patch
'@bitakit/marketplace': patch
'@bitakit/next-intl': patch
'@bitakit/plans': patch
'@bitakit/property-inspector': patch
'@bitakit/quick-search': patch
'@bitakit/scheduler': patch
'@bitakit/server-settings': patch
'@bitakit/shell': patch
'@bitakit/usage': patch
'@bitakit/webhooks': patch
'@bitakit/workflows': patch
---

Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
"AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.
