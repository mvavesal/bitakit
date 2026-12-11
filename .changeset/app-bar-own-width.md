---
'@bitakit/ui': patch
'@bitakit/quick-search': patch
---

The app bar follows its own width instead of the window's. Beside a docked assistant the bar is
narrower than the screen: it grew to two or three rows (search, sidebar button and AI button on
lines of their own). Now the bar is a size container (`@container/app-bar`); its three columns
start at 64rem of its own width, and the quick search trigger turns into its icon square below
28rem of it (`@max-md/app-bar:…`), as it already did on phones. A docked side panel's title stays
on its one line and ends in "…" instead of breaking inside a word.
