---
'@bitakit/cli': patch
---

`bitakit build` registers a package's layout files (`ui/layouts/<family>.tsx`,
`ui/layouts/<family>/<variant>.tsx`) as candidates for `layout.<family>`, as it does for a plugin inside an
app; until now they were compiled and then left out. `dist/plugin.slots.json` gains `contributions`: the
components a package puts into slots (`slot`, the variant as `key`, `file`).

`bitakit shell`, `bitakit slots` and `bitakit doctor` list the candidates of installed packages from that
record. `bitakit shell use` also takes an installed package's name (`npx bitakit shell use @acme/rail`); a
plugin's or a package's name alone means its `default` variant and the command names the others. New option
`--all` chooses every part a package brings (a frame, a sign-in frame, screens). A package built with an
older CLI records no candidates: rebuild it with this one.

The app skill's layout reference describes Shell's frame options, the parts a frame composes and how to
offer a frame as a package.
