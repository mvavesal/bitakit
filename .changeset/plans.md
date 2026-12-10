---
'@bitakit/plans': patch
---

New package `@bitakit/plans`: which plan an organization is on and what that plan says about a
feature. Plans are data (`planSetSchema`), set in the app's configuration or stored by an admin
app; plugins declare features as files (`server/contributions/plan-features/<id>.ts`,
`definePlanFeature`) and ask `value` / `allows`. Operation `plans.current` for members, admin
operations `plans.admin.state` and `plans.admin.save`.
