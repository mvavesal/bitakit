---
'@bitakit/create-app': patch
---

`--preset saas` starts an app from the SaaS base: sign-in with Better Auth, organizations with
roles, settings kept on the server for each person and organization, and jobs that survive a
restart. A preset is a template that ships with the generator in `presets/<name>/` and follows the
same manifest and rules as the other templates.
