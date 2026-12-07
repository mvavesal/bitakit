---
'@bitakit/cli': patch
---

Plugin packages and app plugins ship agent skills in `skills/<name>/SKILL.md` (the Agent Skills format: frontmatter `name`, equal to the folder, and `description`). `bitakit add skill <name>` writes a starter skill (`--plugin <id>` in an app). `bitakit build` checks each skill, copies it to `dist/skills/<name>/` and lists it (name and description) in `dist/plugin.provides.json`; a package with skills and nothing else is the new page sort `skill`, which `marketplace init`, `shots` and `check` accept (no pictures required). `bitakit init` copies the skills of the app's installed packages and enabled plugins into `.agents/skills/` and `.claude/skills/` with the same stamp as BitaKit's own skill, now including its source; `--update-agent-files` updates unedited copies of the same source and keeps edited ones, and two sources that ship one skill name install neither. `writePackageSkills(root, { update })` is exported for app generators.
