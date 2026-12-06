---
'@bitakit/marketplace': patch
---

New item type **Starter**: a complete app people create with one command and continue in their own code.
It is a third install way, `create`, beside `build` (Package) and `in-app` (Instant), with BitaKit's own
kind `bitakit.starter` and the artifact format `bitakit.starter@1` (`starterFormat`): one gzipped tar
archive of the app's files. A product profile cannot declare a `create` kind; an app made for a product is
a `bitakit.starter` that names the product.

- `starterCheck()`, `starterLimits`, `starterRefusal` and `starterSetupFile` are the rules about what such
  an archive may hold (only files and folders inside the project, no environment file but `.env.example`,
  no `node_modules` or `.git`, a root `package.json`, at most 20,000 files and 200 MB unpacked), for every
  program that reads one.
- `starterCommand(item)` writes the command that creates the app
  (`npm create @bitakit/app@latest <slug> -- --starter <id>`). `ItemDetail` shows it as the Install of a
  starter, with "Copy create command" in its menu; cards and the Type facet show the Starter badge.
- Lists hold starters only for the new filter `starters: true` (`/v1/items?starters=true`), which a
  marketplace's own pages send. The in-app plugin never asks for them, so an app's marketplace and
  clients released before starters list none; a starter's page opened in an app says that it is a new app.
- A long command in the Install dialog now wraps inside the dialog instead of being cut off.
