# AI credits

Give every organization one balance of AI credits that model calls use up. Owners see how much is left and how long it lasts at the current pace, set monthly limits for people, and buy more credits in packs when they run low.

![The balance, how long it lasts, daily use and packs](screenshots/01-balance-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/settings/ai-credits` |
| Services | `ai-credits.balance` |
| Events | `ai-credits.empty`, `ai-credits.low` |
| Server operations | `ai-credits.buy` (aiCredits: manage), `ai-credits.confirm` (organization), `ai-credits.limit` (aiCredits: manage), `ai-credits.limits` (aiCredits: read), `ai-credits.meter` (organization), `ai-credits.overview` (aiCredits: read), `ai-credits.packs` (organization) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations and AI's in `bitakit.config.ts` (`server: { publish: ['ai.*', 'ai-credits.*'] }`). Credit packs are sold through `@bitakit/billing` and its payment provider; without billing, credits come from the starter amount and the plans only. A model's price in credits per thousand tokens, the starter credits and the packs are options in `bitakit.config.ts`.

## How to use it

1. Open **Settings › AI credits** as an owner or admin.
2. Read the balance: the share left since credits were last added, today's and this month's use, and how many days it lasts at this pace.
3. Buy a pack when credits run low; the balance grows when the payment is confirmed.
4. Set a monthly limit for people, so one person cannot use up the organization's credits.

![Monthly limits per person and the credits added](screenshots/05-limits-laptop.png)

## Configuration

<!-- BEGIN:bitakit-configuration -->
<!-- END:bitakit-configuration -->

The app's options, in `configOverrides['ai-credits']` of `bitakit.config.ts`:

| Option     | Default                          | What it sets                                                                         |
| ---------- | -------------------------------- | ------------------------------------------------------------------------------------ |
| `starter`  | `0`                              | The credits every organization gets once                                             |
| `price`    | `{ in: 1, out: 5, cached: 0.1 }` | Credits per thousand tokens, for a model without its own price                       |
| `prices`   | `{}`                             | A price per model, by the model's name                                               |
| `packs`    | Three sample packs               | The packs to buy: credits, amount in cents and currency; set your own before selling |
| `lowShare` | `0.2`                            | The share left at which owners hear that credits run low                             |

## Permissions

- `aiCredits` (read): see the balance and the use.
- `aiCredits` (manage): buy packs and set monthly limits.

## Good to know

- Starter credits and a plan's credits are added once per organization, never on every change of plan.
- Owners and admins get a note when a fifth or less is left and when the credits are used up, in the app and by email (with Notifications).
- When the credits are used up, AI features stop with a clear message instead of an error.
