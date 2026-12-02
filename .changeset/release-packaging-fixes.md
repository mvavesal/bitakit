---
'@bitakit/orpc': patch
'@bitakit/mcp': patch
'@bitakit/cli': patch
'@bitakit/create-app': patch
---

`@bitakit/orpc` and `@bitakit/mcp` build `dist` before packing; their 0.3.1 tarballs shipped without it and could not be imported. `bitakit doctor` reports the installed version of packages that do not export `./package.json`, such as `@bitakit/core` and `@bitakit/next`, instead of "missing". New Next.js apps start from create-next-app 16.4.6 (Next.js 16.4.6), which fixes the moderate advisories in Next.js 16.0.0–16.4.4.
