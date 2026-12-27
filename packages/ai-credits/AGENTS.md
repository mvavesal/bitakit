# @bitakit/ai-credits consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

One balance of AI credits per organization that model calls of `@bitakit/ai` use up. Before each
call it checks the balance and the monthly limits; after it, the call is charged once by its
tokens. Owners and admins buy packs, set limits, and are told when credits run low or out. Not
installed means unlimited.

It needs `@bitakit/ai` and `@bitakit/data` (two tables, each the organization's own: `AiCredit`,
an append-only ledger, and `AiCreditLimit`). It works with these when the app has them, and
never requires them:

- `@bitakit/billing`: packs are billing items, paid on the provider's page; credits arrive once
  per payment.
- `@bitakit/inbox`: topics `ai-credits.low` and `ai-credits.empty` for the organization's
  managers.
- `@bitakit/plans`: the plan feature `ai-credits`.

## Set it up

`npx bitakit setup @bitakit/ai-credits` writes `server.publish` and the roles below; an app
created with the package has them. Prices and packs are the app's own.

```ts
// bitakit.config.ts
export default defineBitaKit({
  server: { publish: ['ai.*', 'ai-credits.*'] },
  configOverrides: {
    'ai-credits': {
      // Credits every organization gets once.
      starter: 500,
      // Credits per 1,000 tokens: sent, read from the provider's cache, written. Others: `price`.
      prices: { 'anthropic/claude-sonnet-5.5': { in: 1, out: 5, cached: 0.1 } },
      // Packs on sale (amount in cents). Placeholders until set.
      packs: [{ id: 'small', credits: 2000, amount: 1000, currency: 'eur' }],
      // Low = this share (or less) of what was there after credits were last added.
      lowShare: 0.2,
    },
  },
});
```

```ts
// src/roles.ts: who sees the credits, who buys them and sets limits
owner: { aiCredits: ['read', 'manage'] },
admin: { aiCredits: ['read'] },
```

A plan of `@bitakit/plans` that states `features: { 'ai-credits': 5000 }` grants that amount
once when the organization is on it (each plan once). Without a stated amount, the starter
credits count.

## What people see

Settings › Organization › AI credits. For those with `aiCredits: ['read']`: the balance with a
bar of what is left since credits were last added, used today and this month, how long they last
at this pace, credits used per day, buying packs (with `manage`), the monthly limits (a default
for everyone, single people, places) and the credits added. Everyone else sees their own use
this month. A refused call says why: used up (`AI_CREDITS_EMPTY`, worded for buyers and for
everyone else), the person's limit (`AI_CREDITS_PERSON_LIMIT`), the place's limit
(`AI_CREDITS_PLACE_LIMIT`).

## Places

Limits per place need the app to name its places (KnightCMS: workspaces):

```ts
onStart(() =>
  getService(services, aiCredits).addPlaces({
    label: 'Workspaces',
    noun: 'workspace',
    list: async (organizationId) => /* [{ id, name }] */,
  }),
);
```

## Changing the decisions

Three chains, each wrapped or replaced by other plugins; the last added runs first and gets
`next`:

```ts
const credits = getService(services, aiCredits);
credits.onPrice('my-plugin.discount', async (call, next) => 0.5 * (await next()));
credits.onAllow('my-plugin.trial', (question, next) =>
  question.feature === 'trial' ? { ok: true } : next(),
);
credits.onLevel('my-plugin.level', (state, next) => (state.balance < 100 ? 'low' : next()));
```

Trusted server code adds or corrects credits with `add({ organizationId, credits, kind, key })`;
`key` makes it happen once.

## Operations

- `ai-credits.overview`, `ai-credits.limits` (`aiCredits: ['read']`).
- `ai-credits.limit`, `ai-credits.buy` (`aiCredits: ['manage']`).
- `ai-credits.meter`, `ai-credits.packs`, `ai-credits.confirm` (organization).

## Limits

- Amounts are stored in thousandths of a credit; figures show whole credits.
- The last call before the stop may take the balance slightly below zero.
- No automatic top-up; packs only.
