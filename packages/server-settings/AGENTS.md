# @bitakit/server-settings — guide for agents

> For agents building an app with this package (it ships in
> `node_modules/@bitakit/server-settings`). To change the package itself, follow the repository's
> own AGENTS.md instead.

Keeps BitaKit settings in the app's database instead of the browser: a person's own values
(`scope: 'user'`) and an organization's (`scope: 'organization'`). They follow the person to every
browser and server code can read them. `device` settings and everything before sign-in stay in the
browser. `settings.ts` files stay unchanged.

Plugin ID: `server-settings`. It brings two tables (`server/models/setting.zmodel`):
`UserSetting`, a person's own values (`@@person`), and `OrganizationSetting`, an organization's
(`@@owner`). The database keeps their rows apart by itself (see `@bitakit/data`). It provides the
`settings.storage` contract in the browser and on the server.

## Set up

1. Install it beside `@bitakit/data` and set up the app's database once (see
   `node_modules/@bitakit/data/AGENTS.md`).
2. Let the browser call its operations:

   ```ts
   // bitakit.config.ts
   import { defineBitaKit } from '@bitakit/discovery';

   export default defineBitaKit({ server: { publish: ['server-settings.*'] } });
   ```

3. Create the tables: `npx bitakit-data migrate`.

The app needs a `requestContext` provider (its sign-in), as for every server operation.

## What it offers

| ID                                        | What                                                 | Who                                               |
| ----------------------------------------- | ---------------------------------------------------- | ------------------------------------------------- |
| `server-settings.load/save/reset`         | the signed-in person's own values                    | `access: 'user'`                                  |
| `server-settings.organization.load`       | the active organization's values, with `writable`    | `access: 'organization'`                          |
| `server-settings.organization.save/reset` | change the active organization's values              | permission `organizationSettings: ['manage']`     |
| server service `server-settings.store`    | `load`, `save`, `reset` for one request (`ctx`)      | the plugin's operations, server code with a `ctx` |
| the same service                          | `values(scope, ownerIds, keys)` over several holders | trusted server code only                          |

- The app decides who holds `organizationSettings: ['manage']`: grant it in `src/roles.ts`
  (`owner: { standard: 'owner', grants: { organizationSettings: ['manage'] } }`). The app's
  `requestContext` provider answers `can` from its roles (with Better Auth:
  `hasOrganizationPermission` of `@bitakit/better-auth/access`). Without a grant nobody changes
  an organization's settings.
- `services['server-settings'].store.values('user', userIds, ['notifications.email'])` reads the
  choices of several people at once, for example to decide who gets an email.
- On the server, `await settings.<plugin>.<name>.load()` in an operation reads the stored value.
- `store.load(ctx, scope, keys)`, `store.save(ctx, scope, key, value)` and
  `store.reset(ctx, scope, key)` work for the request `ctx`: its signed-in person for scope
  `'user'`, its organization for `'organization'`. They take no owner. `save` and `reset` answer
  `true` when the stored value changed (a new or different value, a removed one) and `false` when
  nothing did.
- `startingValues` in the plugin's config is what a setting starts with in this app where its
  package's own default does not fit, by setting key. It applies while nothing is stored (also
  before sign-in and after a reset); a stored value and a person's choice always win, and reading
  never writes it.

  ```ts
  // bitakit.config.ts
  export default defineBitaKit({
    server: { publish: ['server-settings.*'] },
    configOverrides: { 'server-settings': { startingValues: { 'shell.contentWidth': 'full' } } },
  });
  ```

  It is this plugin's config, so it goes into `configOverrides` under the plugin's ID. A file in
  `src/configs/` does not reach it: those files are the options of packages that declare
  `bitakit.configuration`.

## Rules

- A value is JSON of at most 16 KB. Never store secrets in a setting.
- `store.values` takes the holders as given: call it only from trusted server code, never with
  ids from input. Everything else goes through `ctx`.
- When the app removes an account or an organization, `getService(services, database)`'s
  `removePerson(id)` / `removeOwner(id)` remove their settings with the rest of their rows.
- Without the published operations the plugin warns once in the console and every value stays in
  the browser, as if it were not installed.
- A value the browser already had is taken over once when the server has none, so nobody's choices
  reset when the plugin is installed.
- To audit or react to changes, observe the store in the app: a service interceptor on
  `server-settings.store` (`after`, methods `save` and `reset`). Its arguments are the request
  (`ctx`: who asked, for which organization), the scope and the key; its result `true` says that
  something changed. The store itself keeps no history.
