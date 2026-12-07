---
'@bitakit/create-app': patch
'@bitakit/cli': patch
'@bitakit/marketplace-format': patch
---

`create-app <directory> --plugin theme` and `--plugin skill` start a plugin package that ships only a theme (`src/themes/<id>.json`, with the playground that offers it under Settings → Themes) or only an agent skill (`src/skills/<id>/SKILL.md`, without a playground), named like the plugin ID and without the sample feature, so its marketplace page is a Theme's or a Skill's from the start. `--plugin` alone still starts a feature package, and the first question of an interactive run offers all three. `@bitakit/cli` exports `themeFile` and `skillFile`, the starter files of `bitakit add theme` and `bitakit add skill`; the publishing skill names the two starts.
