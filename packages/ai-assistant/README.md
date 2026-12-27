# @bitakit/ai-assistant

A chat beside every page of a BitaKit app. It answers with the app's own operations as tools:
reading ones run, changing ones ask the person first. It acts as the signed-in person, so it can do
exactly what they may do. Each person keeps their chats; model calls go through `@bitakit/ai`.

`npx bitakit setup @bitakit/ai-assistant` publishes `ai-assistant.*` in `bitakit.config.ts` and adds
the route the panel streams from:

```ts
// src/app/api/ai-assistant/route.ts
import { assistantHandler } from '@bitakit/ai-assistant/route';
import { server } from '@/bitakit.gen.server';

export const { POST } = assistantHandler(server);
```

Then give operations a `title` and a `description`, and offer them (`ai-assistant.tools`) or name them
in `configOverrides['ai-assistant'].tools`. See `AGENTS.md`.

The panel is called "AI assistant" until the app gives it its own name (`configOverrides['ai-assistant'].name`).

Up to 0.3.1 this package was `@bitakit/assistant` with the plugin id `assistant`. The package, the plugin id, its
operations and services (`ai-assistant.*`), its text keys (`aiAssistant.*`) and the default route
(`/api/ai-assistant`) were renamed; the table `AssistantChat` and the exported names kept theirs.
