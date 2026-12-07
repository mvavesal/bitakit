---
'@bitakit/create-app': patch
---

`--plugin` writes a package that is ready for its marketplace page: the page skeleton and scene list, sample data in the playground, the scripts `shots` and `page:check`, Playwright as a dev dependency, both agent skills and the marketplace's MCP config at the package root, and `README.md`, `AGENTS.md` and `CLAUDE.md` in `files`. New options for `--plugin`: `--name @scope/name`, `--summary`, `--repository` and `--homepage`. Plugin names that `bitakit add plugin` refuses are refused here too.
