---
'@bitakit/create-app': patch
---

New option `--with <items>`: adds items of the BitaKit marketplace to the app being created, such as `--with bitakit/layout-01,bitakit/scheduler`. One option for every kind of item; the ids are comma-separated and the option may be repeated. The generator reads and checks every item before anything is written, adds each npm package at the version its listing names, adds the feature an item is or needs, chooses an item for the replaceable parts it fills in `bitakit.config.ts`, and copies the agent skills the installed packages ship into `.agents/skills/` and `.claude/skills/`. A community publisher's item needs a yes, or `--yes` outside a terminal. `--with` works with `--template` and cannot be combined with `--starter` or `--plugin`. `--starter` and `--with` now read an item the same way: `--starter` with an item that is a package says to use `--with`, and a mistyped id is called a marketplace item, not a starter.
