---
'@bitakit/cli': patch
---

New command `bitakit publish`: inside a plugin package it hands one version in to a BitaKit marketplace as
a draft and prints its preview link (`--submit` also hands it in for review). It writes the listing itself
from `package.json` (name, version, description, `bitakit.title`, `memberOf`, `dependencies`), npm's
integrity of the version and the package's `marketplace/` folder (`icon.*`, `cover.*`, `screenshots/`,
`videos/`, an optional `README.md` and a `listing.json` with only the fields set by hand). `--dry-run`
prints the listing and the files and sends nothing; `--json` is for scripts and agents. A folder that
already holds one complete version is handed in as it is (`bitakit publish <folder>`).

New commands `bitakit login`, `logout`, `whoami` and `marketplace status`. `login` shows a code, the
person confirms it on the marketplace, and the computer receives a publisher key of its own for one
publisher (not the person's sign-in; 90 days; revocable on the marketplace), stored in the user's config
folder and readable only by them. `publish` uses that key, or `BITAKIT_MARKETPLACE_TOKEN` when it is set
(CI jobs and servers). `marketplace status` lists what was handed in with the reviewer's notes.
