---
'@bitakit/discovery': patch
---

`describeBitaKit` returns `slotContributions`: the components installed packages put into slots (`slot`, the
variant of a layout file as `key`, the runtime `plugin` ID, `file`), read from the `contributions` of their
`dist/plugin.slots.json`. A layout family that only a package's layout file names counts as declared, as it
does for the app's own files. Packages built before the record listed them are missing there and attach at
run time only.

The stylesheet audit of installed packages is faster: one run reads each script once and resolves each of
its imports once, whichever packages reach it (they share most of their import graph). What it reports is
unchanged, and nothing is kept between runs.
