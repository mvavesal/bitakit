# @bitakit/ai-assistant — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/ai-assistant`).
> To change the package itself, follow the repository's own AGENTS.md instead.

A chat beside every page. It answers with the app's own operations as tools and keeps each
person's chats. It acts as the signed-in person: every tool call goes through
`server.call(id, input, request, { exposedOnly: true })` with the person's request, so it can do
exactly what the person may do and nothing more. Model calls go through `@bitakit/ai` (its gates,
usage records and, with `@bitakit/ai-credits`, credits).

## Use it

1. Install `@bitakit/ai-assistant` beside `@bitakit/ai` and `@bitakit/data`.
2. Run `npx bitakit setup @bitakit/ai-assistant` (an app created with the package has it). It
   publishes the operations (`server: { publish: ['ai-assistant.*'] }` in `bitakit.config.ts`) and
   adds the route the panel streams from:

```ts
// src/app/api/ai-assistant/route.ts (Next.js)
import { assistantHandler } from '@bitakit/ai-assistant/route';
import { server } from '@/bitakit.gen.server';

export const { POST } = assistantHandler(server);
```

3. `bitakit-data migrate` adds the table `AssistantChat`.

The button sits in the app bar (slot `app-bar.end`) for people inside an organization; the panel
opens beside the page (a full sheet on phones). Without a model key (`OPENROUTER_API_KEY` or
`OPENAI_API_KEY`) the panel says so and answers nothing.

## Tools

- A tool is an exposed operation. `type: 'query'` runs at once; any other operation waits: the chat
  shows a card with its title and input, and it runs only after the person chooses Allow. Decline
  tells the model no.
- The model chooses by the operation's `title` and `description`; `.describe()` its input fields.
  The chat shows the title ("Looked up: AI usage", "Done: Add an item").
- Plugins offer theirs when they start, as an optional neighbour:

```ts
const assistantTools = serviceKey<{ offer(ids: readonly string[]): () => void }>(
  'ai-assistant.tools',
);
onStart(() => {
  withdraw = findService(services, assistantTools)?.offer(['notes.list', 'notes.add']);
});
onStop(() => withdraw?.());
```

- The app adds and removes in `configOverrides['ai-assistant'].tools`: `{ 'notes.archive': true,
'ai-credits.overview': false }`. An ID that is not an exposed operation is left out with one
  warning. Offered today: `ai.usage`, `ai-credits.overview`, `ai-credits.meter`, `inbox.list`,
  `inbox.unread`.
- A tool's result reaches the model as JSON (cut at 24,000 characters); a refusal as
  `CODE: message`, which the model explains.

## Configuration (`configOverrides['ai-assistant']`)

| Key            | Default               | What it does                                                  |
| -------------- | --------------------- | ------------------------------------------------------------- |
| `name`         | `'AI assistant'`      | The panel's title and what the assistant calls itself         |
| `instructions` | `''`                  | The app's own rules, added after the assistant's              |
| `starters`     | `[]`                  | Up to four questions the empty chat offers                    |
| `tools`        | `{}`                  | Operation IDs: `true` adds, `false` removes                   |
| `steps`        | `8`                   | Model steps per answer (each tool round is one), 1 to 20      |
| `endpoint`     | `'/api/ai-assistant'` | Where the panel sends questions, if the route lives elsewhere |

## From screens

- `useAssistantScreen({ … })` from `@bitakit/ai-assistant/react` tells the assistant what the open page
  shows (a record's name and id, a filter): short facts, never secrets. The model gets them with
  the path and title as data, never as rules.
- `useAssistant().ask(text, { send })` opens the panel with a question in the prompt; with `send`
  it is asked at once in a new chat. The client service is `ai-assistant.panel`.

## What it keeps

- `AssistantChat`: one row per chat, the rows of one person in one organization (`@@owner` and
  `@@person`). Someone else's chat is "not found". The chat's id comes from the browser and is
  unique per person only.
- At most 200 chats per person and organization (the oldest leave), 512 KB per chat (the oldest
  answers leave, the first question stays), titles of 80 characters from the first question.
  A renamed chat keeps its name.
- An app that answers in a route of its own keeps a chat with the server service
  `ai-assistant.history`: `save(ctx, key, messages, { title })` (with `list`, `get`, `rename`,
  `remove`); the same limits apply. Without `ai-assistant.*` in `server.publish` the button and
  the panel stay away.
- Operations: `ai-assistant.about`, `ai-assistant.chats`, `ai-assistant.chat`, `ai-assistant.rename`,
  `ai-assistant.remove` (published) and `ai-assistant.open` (private: the route's turn, holds functions).

## Refusals

- Before the first word (gates of `@bitakit/ai`, credits, limits, no model): the route answers the
  refusal as JSON with its status and `reason` (`AI_OFF`, `AI_RATE_LIMITED`,
  `AI_CREDITS_EMPTY` …); the panel shows its sentence.
- At a later step of the same answer: the answer ends with the refusal's sentence.
- The route takes same-origin requests only (`origin`, `trustedOrigins` as in `fetchHandler`),
  1 MB per request and 200 messages.

## Not here (yet)

Voice, rating answers, per-organization rules for tools, places (KnightCMS's workspaces),
outside AI apps (use `@bitakit/mcp` with the same operations).
