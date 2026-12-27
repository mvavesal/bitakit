# @bitakit/plans consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

Which plan an organization is on, and what that plan says about a feature. A plan is data (a
name, a few words, a value per feature). A feature belongs to the plugin that declares it; the
plugin asks for the value and decides itself what it means. Without plans every feature answers
its default, so a plugin behaves as it did before plans existed.

It needs `@bitakit/data` (one table, `StoredPlanSet`, only the server reads it).

## A plugin declares a feature

```ts
// src/plugins/notes/server/contributions/plan-features/shared-notes.ts
import { definePlanFeature } from '@bitakit/plans';

export default definePlanFeature({
  kind: 'number',
  ceiling: true,
  label: 'Shared notes',
  default: 0,
});
```

The file's name is the feature's id, as plans write it. An id exists once in an app (a start
error otherwise). `kind` is `number` or `boolean`; `ceiling: true` marks a number where 0 means
no limit.

## A plugin asks

```ts
import { getService } from '@bitakit/core';
import { plans } from '@bitakit/plans';

const book = getService(services, plans);
await book.value(ctx.organization.id, 'shared-notes'); // 2
await book.allows(ctx.organization.id, 'voice-calls'); // true | false
```

Asking for a feature nobody declared is an error. A source that fails stops the question: refuse
instead of guessing.

## The app defines the plans

`npx bitakit setup @bitakit/plans` writes `server.publish` (setting billing up does it too); the
plans are the app's own.

```ts
// bitakit.config.ts
export default defineBitaKit({
  server: { publish: ['plans.*'] },
  configOverrides: {
    plans: {
      set: {
        default: 'free',
        plans: [
          { id: 'free', name: 'Free', badge: true, features: { 'shared-notes': 2 } },
          { id: 'team', name: 'Team', features: { 'shared-notes': 0 } },
        ],
        organizations: { '<organization id>': 'team' },
      },
    },
  },
});
```

Every organization is on `default` unless `organizations` names another plan for it. The set is
checked at start (`planSetSchema`): a plan defined twice or a default that does not exist stops
the app.

## Operations

- `plans.current` (members of the organization; publish it): the organization's plan with the
  features it sets, `{ plan: { id, name, summary, badge, contact, features } | null }`.
- `plans.admin.state` and `plans.admin.save` for the operator's admin app
  (`@bitakit/admin-api`; called as `plans.state` and `plans.save`): the set in force with its
  `version`, and storing a whole set. A stored set wins over the configured one as a whole.
  `save` takes the `version` read before, so two admins never overwrite each other
  (`PLANS_CHANGED`, 409); a set that is wrong or names an undeclared feature is `PLANS_INVALID`.

## More places plans come from

`getService(services, plans).addSource({ id, priority?, read })`: `read` answers a whole set or
null. Higher priority is asked first (the stored set uses 10, the configuration 0).

`addAssignment({ id, planOf })` is a place an organization's plan comes from: `planOf(id)` answers
a plan id or null. `@bitakit/billing` installs one for the plan an organization pays for. The
set's own `organizations` win over every assignment (an admin's choice stays); a plan id the set
does not define is ignored; the last one installed is asked first.

## Prices

A plan sold through `@bitakit/billing` names the payment provider's prices:
`prices: { month: 'price_…', year: 'price_…' }`. The amounts are read from the provider, never
written here. A price belongs to one plan only (a start error otherwise): that is how a payment
names the plan it pays for.

`viewOf(plan)` answers any plan as people see it (its words and the labels of its features), for
screens that show the plans to choose from.

## Limits

- Prices are ids only; checkout and subscriptions are `@bitakit/billing`'s.
- `organizations` lives inside the set: fine for the organizations that are not on the default
  plan, not for hundreds of thousands of them.
- The words of a plan are English with an optional German copy (`de`); other languages are open.
- No screen yet.
