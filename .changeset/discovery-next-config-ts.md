---
'@bitakit/discovery': patch
---

Apps that declare roles or permissions load again with a TypeScript `next.config.ts`. Next's fallback config loader compiles the modules it imports to CommonJS, where `import.meta.resolve` answers a plain path; discovery now accepts it as well as a file URL instead of failing with `Invalid URL`.
