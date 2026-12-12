# @bitakit/usage

![BitaKit Usage. Count what an organization uses.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/usage.webp)

How often something happened for an organization and how much of it, counted per hour without
slowing a request.

```ts
getService(services, usage).record({ ownerId: ctx.organization.id, meter: 'notes.shared' });
await getService(services, usage).total(ownerId, 'api', startOfMonth); // for a plan's ceiling
```

API key calls are counted by themselves (meter `api`); operation `usage.days` answers the days
for a chart. See `AGENTS.md`.
