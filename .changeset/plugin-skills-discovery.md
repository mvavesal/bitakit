---
'@bitakit/discovery': patch
---

`describeModule` lists a plugin's agent skills (`skills/<name>/SKILL.md`), and `describeBitaKit` returns `packageSkills`: the skill folders installed plugin packages ship beside their built entry (`dist/skills/<name>/`), with the package name and version. Discovery only lists them; generation never reads them.
