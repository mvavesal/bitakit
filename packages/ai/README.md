# @bitakit/ai

The app's connection to AI models (OpenRouter or OpenAI-compatible) and one place every model
call goes through: gates before it, one record of its tokens after it.

```ts
const { text } = await getService(services, aiModels).text(ctx, { feature: 'summary', prompt });
```

Settings › Organization › AI shows the models the organization offers and what was used. Add
`@bitakit/ai-credits` for credits and monthly limits. See `AGENTS.md`.
