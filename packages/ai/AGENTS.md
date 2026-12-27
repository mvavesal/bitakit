# @bitakit/ai consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

The app's connection to AI models, and one place every model call goes through. A plugin asks
for a model for one request, the call passes the gates (credits, limits) first, and afterwards
its tokens are recorded once – who called, for what, where, with which model. The organization
chooses which of the app's models its people may use, and sees what was used.

It needs `@bitakit/data` (one table, the organization's own: `AiCall`). It uses
`@bitakit/server-settings` when installed (the organization's model choice). The AI SDK (`ai`,
`@ai-sdk/openai`) comes with it.

## Set it up

`npx bitakit setup @bitakit/ai` writes `server.publish` and the roles below; an app created with
the package has them. The key and the models are the app's own.

```bash
# .env.local – one of them; OpenRouter first when both are set
OPENROUTER_API_KEY=…
OPENAI_API_KEY=…
```

```ts
// bitakit.config.ts
export default defineBitaKit({
  server: { publish: ['ai.*'] },
  configOverrides: {
    ai: {
      models: [
        { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet' },
        { id: 'google/gemini-3.8-flash', label: 'Gemini Flash' },
      ],
      default: 'anthropic/claude-sonnet-5.5',
      // Calls per person per minute (0 = no limit), the day boundary for the figures, the app's name at OpenRouter.
      perMinute: 20,
      zone: 'Europe/Berlin',
      appName: 'My app',
    },
  },
});
```

```ts
// src/roles.ts: who sees what was used
owner: { ai: ['read'] },
admin: { ai: ['read'] },
```

Without `models`, the provider's default model is offered (`AI_MODEL` overrides it). Without a
key, nothing is connected: the section says so and every call is refused (`AI_OFF`).

## Calling a model

```ts
import { aiModels } from '@bitakit/ai';

// The simple way: one text, with the gates before and the record after.
const { text } = await getService(services, aiModels).text(ctx, {
  feature: 'summary', // what the call is for, in the figures
  place: workspaceId, // optional: where (a workspace, a project)
  system: '…',
  prompt: '…',
});

// Streaming or tools: take the model, admit, call the AI SDK yourself, then report the usage.
const call = await getService(services, aiModels).model(ctx, { feature: 'chat' });
await call.admit(); // throws the gate's OperationError (403 with its reason)
const result = streamText({ model: call.model, prompt });
await call.used(await result.usage); // exactly once per call
```

The person's pick (`model`) is used only when the organization offers it; otherwise its default,
then the app's.

## Gates and listeners

```ts
const remove = ai.addGate({
  id: 'my-plugin.quiet-hours',
  check(question, ctx) {
    if (night()) throw new OperationError('FORBIDDEN', 'Not at night.', { reason: 'QUIET' });
  },
});
const stop = ai.onUsed(async (call) => {
  /* one recorded call: tokens, person, feature, place */
});
```

Every gate runs before every call; a listener hears every recorded call and is awaited, and its
failure is logged without undoing the record. `@bitakit/ai-credits` is one gate and one listener.

## What people see

Settings › Organization › AI: the models the organization offers (at least one stays on) and its
default, then usage: calls, tokens sent and written, people, tokens per day, and tables per
person, model and place, over a chosen range.

People's names come from the app's sign-in: the contract `organizationPeople` of `@bitakit/core`
(`@bitakit/better-auth`'s sign-in service answers it). This package reads no sign-in table.
`peopleNames(services, organizationId, ids?)` is the same question for other server code
(`@bitakit/ai-credits` asks it). Where the app's sign-in does not answer it yet, the names
are still read from the tables `member` and `user` for one more release.

## Operations

- `ai.connection` (organization): the provider and the app's models, or null.
- `ai.usage` (`ai: ['read']`): the report for `{ range }` – `today`, `7d`, `30d`, `90d`, `month`,
  `last-month`, `12m`.

## Limits

- One connection per app (OpenRouter or OpenAI-compatible); an organization's own key is not
  part of this package.
- Text models only: no images, voice or embeddings yet.
- The address of the provider may point elsewhere only on this computer (`OPENROUTER_API_URL`,
  `OPENAI_API_URL` on `localhost`/`127.0.0.1`), for stand-ins in checks.
