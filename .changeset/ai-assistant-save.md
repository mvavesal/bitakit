---
'@bitakit/ai-assistant': patch
---

The history service keeps a chat for an app that answers in a route of its own: `save(ctx, key, messages, { title })`
is public beside `list`, `get`, `rename` and `remove`. The package asks for the same AI SDK versions as `@bitakit/ai`
(`ai ^7.0.166`, `@ai-sdk/react ^4.0.170`), so an app that has them keeps one copy.
