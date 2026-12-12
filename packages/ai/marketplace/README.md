# AI

One model connection for the whole app, and for every organization a choice of the AI models its people may use. Each model call passes one gate before it runs and leaves a record after it, so owners see what was used, by whom and when.

![The models an organization offers and 30 days of usage](screenshots/01-usage-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/settings/ai` |
| Settings | `ai.models`, `ai.defaultModel` |
| Services | `ai.reports` |
| Server operations | `ai.connection` (organization), `ai.usage` (ai: read) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations in `bitakit.config.ts` (`server: { publish: ['ai.*'] }`), so its settings page can call them. The app reaches the models through OpenRouter or OpenAI: set `OPENROUTER_API_KEY` or `OPENAI_API_KEY` in the server's environment (OpenRouter wins when both are set). Without a key, AI features answer that no AI model is connected. The models the app offers, the default model and the calls a person may make per minute are options in `bitakit.config.ts`.

## How to use it

1. Open **Settings › AI** as an owner or admin.
2. Tick the models people in the organization may use; at least one stays on.
3. Pick the default model, used when nobody chose another one.
4. Read **Usage**: calls, tokens sent and written, and how many people used AI, per day for the last 7, 30 or 90 days, as a chart or as a table.

![The usage on a phone](screenshots/04-usage-phone.png)

## Configuration

<!-- BEGIN:bitakit-configuration -->

| Setting | Default | Scope |
| --- | --- | --- |
| `ai.models` |  | organization |
| `ai.defaultModel` | `""` | organization |

<!-- END:bitakit-configuration -->

## Permissions

- `ai` (read): see the organization's AI usage. The models people may use are an organization setting, chosen by whoever may change the organization's settings.

## Extend it

Other plugins call a model through the `ai` service. The gate checks the organization's model choice and the rate limit before the call (and, with AI credits, the balance); the record after it counts the tokens. AI assistant and AI credits build on it.

## Good to know

- A record keeps the model, the feature, the person and the token counts, never the prompt or the answer.
- Every organization's choice and usage are its own.
