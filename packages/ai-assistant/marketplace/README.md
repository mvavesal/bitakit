# AI assistant

A chat beside every page of the app. It answers with the app's own operations as tools, so it works with what people may see and do: reading operations run right away, operations that change something ask the person first. Each person keeps their own chat history.

![An answer from the app's own workflow runs](screenshots/01-answer-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Services | `ai-assistant.panel` |
| Slots it fills | `app-bar.end` |
| Server operations | `ai-assistant.about` (organization), `ai-assistant.chat` (organization), `ai-assistant.chats` (organization), `ai-assistant.open` (organization), `ai-assistant.remove` (organization), `ai-assistant.rename` (organization) |

<!-- END:bitakit-provides -->

## Set it up

The chat talks to the app through its own route: add `src/app/api/ai-assistant/route.ts` with `export const { POST } = assistantHandler(server);` (`assistantHandler` from `@bitakit/ai-assistant/route`, `server` from the app's `bitakit.gen.server`), and publish `ai-assistant.*` in `bitakit.config.ts`. The assistant uses only the operations it is offered: name them in `configOverrides['ai-assistant'].tools`, or a plugin offers its own through `ai-assistant.tools`. Each needs a `title` and a `description`, so the model knows what it does. `configOverrides['ai-assistant'].name` gives the panel your own name.

## How to use it

1. Open the assistant with the sparkle button in the app bar; it opens beside the page you are on.
2. Ask in your own words, or pick a suggested question.
3. When the assistant wants to change something, it shows what it is about to do: allow it or say no.
4. Find earlier chats under **Earlier chats**, rename or remove them there.

![Suggested questions beside the page](screenshots/04-start-laptop.png)

## Extend it

A plugin offers its operations to the assistant through the `ai-assistant.tools` service. The assistant calls them with the same access rules as the person who asks: a query runs, a mutation waits for their OK in the chat.

## Good to know

- It needs the AI plugin and a model connection; with AI credits, its answers use the organization's credits.
- The assistant acts as the signed-in person: it never sees or does more than they may.
- Chats belong to the person and the organization they were held in.
