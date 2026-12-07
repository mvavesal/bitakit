---
'@bitakit/marketplace-format': patch
---

New page sort `theme` (label "Theme"): a package that ships themes and has no page and fills no replaceable part (`itemSortOf({ themes })`); a feature or a frame that also ships a theme keeps its sort. Its pictures are the main scene on `laptop`, `laptop-dark`, `phone` and `phone-dark`, every further scene on `laptop`. The provides record lists `themes` (`{ id, name }`), and "What you get" names them. A plugin listing's `contains` also counts `themes` (`pluginContents`; `packageContains(slotRecord, providesRecord)` reads it), the install steps tell people to choose a theme under Settings → Themes, and `shotsSkeleton({ themes })` starts one scene per theme with the steps that choose it (`themeSteps`, `themeSettingsPath`). The publishing skill describes the sort.
