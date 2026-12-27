---
'@bitakit/cli': patch
---

New command `npx bitakit setup <package>`: writes what an installed plugin package, and the plugin packages it brings, need from the app. It publishes their operations in `bitakit.config.ts`, grants their permissions to owner and admin in `src/roles.ts` (an admin only reads what has both `read` and `manage`) and adds the files of their `template/` folder. It only adds; what the app has stays as it is. `bitakit build` checks a package's `template/` folder and warns while `files` does not ship it.
