---
'@bitakit/marketplace-format': patch
---

New page sort `skill` (label "Skill"): a package that ships agent skills and has no page, fills no replaceable part and ships no theme (`itemSortOf({ skills })`); a feature that also ships a skill stays `feature`. It requires no pictures, like `headless`. The provides record lists `skills` (`{ name, description }`) and "What you get" names them; a plugin listing's `contains` counts `skills`, and the install steps add `npx bitakit init --update-agent-files` (`copySkillsCommand`). `skillNameSchema`, `skillFrontmatterSchema`, `skillLimits` and `reservedSkillNames` describe a skill's frontmatter. The publishing skill describes the sort.
