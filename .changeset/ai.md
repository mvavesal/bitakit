---
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
'@bitakit/ui': patch
'@bitakit/billing': patch
---

`@bitakit/ai` is new: the app's connection to AI models (OpenRouter or OpenAI-compatible) and one
place every model call goes through – gates before it, one record of its tokens after it (table
`AiCall`). Settings › Organization › AI: the models the organization offers and its default, and
usage per day, person, model and place.

`@bitakit/ai-credits` is new: one balance per organization that model calls use up (append-only
ledger `AiCredit`), monthly limits per person and place (`AiCreditLimit`), packs sold through
`@bitakit/billing`, notes to owners and admins when credits run low or out (`@bitakit/inbox`), and
the plan feature `ai-credits` (`@bitakit/plans`). Price, allow and level are chains other plugins
wrap. Settings › Organization › AI credits.

`@bitakit/ui`: `Progress` takes a `tone`; new `BarChart` and `StatTiles`.

`@bitakit/billing`: `ready()` says whether payments are set up; the package ships `styles.css`
so its screens' classes are generated in any app.
