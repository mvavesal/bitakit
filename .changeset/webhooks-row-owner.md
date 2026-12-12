---
'@bitakit/webhooks': patch
---

A new webhook's secret is sealed for the row's owner, which the app's database decides (`defineDatabase(…, { owner })`, e.g. a workspace), no longer for the request's organization. Deliveries open the secret with that owner, so in an app that groups rows by something other than the organization they no longer fail with the secret error.
