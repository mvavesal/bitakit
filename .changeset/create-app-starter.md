---
'@bitakit/create-app': patch
---

New option `--starter <publisher>/<slug>` (or `...@<version>`): start from a complete app of the BitaKit
marketplace. The generator shows what it is and who published it before anything is written, asks before
it creates a community publisher's app (installing runs its code; `--yes` outside a terminal), downloads
the archive, checks it against the listing's SHA-256 and against what a starter may hold, and only then
unpacks it. It asks the questions of the app's `.env.example` and writes the answers to `.env.local` (a file
only its owner can read), names the package after the folder, removes other package managers' lockfiles,
installs, and prints the starter's setup steps. A starter that is a BitaKit app gets this release's agent
rules and skill.
`--marketplace <url>` names another marketplace.
