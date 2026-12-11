# @bitakit/server-settings

BitaKit settings kept in the app's database: a person's own values and an organization's follow
them to every browser, and server code can read them. The plugin brings its own tables through
[`@bitakit/data`](../data).

```bash
npm install @bitakit/server-settings @bitakit/data
```

```ts
// bitakit.config.ts
import { defineBitaKit } from '@bitakit/discovery';

export default defineBitaKit({ server: { publish: ['server-settings.*'] } });
```

```bash
npx bitakit-data migrate
```

Set-up, operations, the permission and the rules are in [AGENTS.md](./AGENTS.md).
