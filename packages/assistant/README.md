# @bitakit/assistant

A chat beside every page of a BitaKit app. It answers with the app's own operations as tools:
reading ones run, changing ones ask the person first. It acts as the signed-in person, so it can do
exactly what they may do. Each person keeps their chats; model calls go through `@bitakit/ai`.

```ts
// src/app/api/assistant/route.ts
import { assistantHandler } from '@bitakit/assistant/route';
import { server } from '@/bitakit.gen.server';

export const { POST } = assistantHandler(server);
```

Publish `assistant.*` in `bitakit.config.ts`, give operations a `title` and a `description`, and
offer them (`assistant.tools`) or name them in `configOverrides.assistant.tools`. See `AGENTS.md`.
