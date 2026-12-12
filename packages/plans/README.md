# @bitakit/plans

![BitaKit Plans. What each plan allows.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/plans.webp)

Which plan an organization is on and what that plan says about a feature.

```ts
// a plugin declares a feature: server/contributions/plan-features/shared-notes.ts
export default definePlanFeature({
  kind: 'number',
  ceiling: true,
  label: 'Shared notes',
  default: 0,
});

// and asks where it matters
await getService(services, plans).value(ctx.organization.id, 'shared-notes');
```

The app defines the plans in `bitakit.config.ts` (`configOverrides.plans.set`); an admin app can
store another set over `@bitakit/admin-api`. A plan names its prices for `@bitakit/billing`, which
sells it; the question stays here. See `AGENTS.md`.
