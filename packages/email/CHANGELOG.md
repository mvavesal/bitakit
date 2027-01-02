# @bitakit/email

## 0.3.5

### Patch Changes

- 3c06530: A system email keeps the space around its card and the card's round corners in mail apps that collapse table borders.

## 0.3.4

### Patch Changes

- 87ddae6: Preserve white button labels in Gmail dark mode for emails with a centered opening. Keep the link and its text usable without images or head styles.

## 0.3.3

### Patch Changes

- 1c9ea13: System emails can opt into a centered heading with an optional illustration in place of the logo and divider. Existing templates retain their standard header.

## 0.3.2

### Patch Changes

- 16c6d22: New package `@bitakit/inbox`: notifications inside an app. Each person's notes in an
  organization live in the plugin's own table; plugins bring topics as files
  (`server/contributions/notification-topics/<name>.ts`, `defineNotificationTopic`) that fire
  after a server operation or on an event; each person chooses per topic where they hear about it
  (the setting `inbox.topics`, kept by `@bitakit/server-settings`); the email copy goes out as a
  system email of `@bitakit/email`. Operations: `inbox.list`, `inbox.unread`, `inbox.read`,
  `inbox.topics`. No screen yet.

  `@bitakit/email`: the system emails service tells the app's own address (`address`), so a sender
  can make a path of the app a full link.

- 16c6d22: System emails as files. A plugin brings what the app sends by itself as plain data
  (`contributions/system-emails/<name>/email.json` and one `<locale>.json` per language), and the
  app turns them on with one file: `defineSystemEmails({ branding })` from
  `@bitakit/email/server`. `getService(services, systemEmails).send({ id, to, values, locale })`
  picks the language, fills the values, draws the email in the app's look and sends it through
  the app's email provider. `bitakit generate` lists the folders of the app, its plugin folders
  and its plugin packages in `src/bitakit.gen.email.json`; the files are read at run time, and a
  mistake in a file stops the start with the file and the reason.

  New entries: `@bitakit/email/system-emails` (the file format, its checks, the filling of
  values), `@bitakit/email/layout` (`mailLayout(...)`: one look, the same function for previews
  and sent emails) and `@bitakit/email/server`. The send contract `emailService` is unchanged.

- Updated dependencies [5296324]
- Updated dependencies [49fcc49]
- Updated dependencies [2443a26]
  - @bitakit/core@0.3.10

## 0.3.1

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/core@0.3.5

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/core@0.3.0

## 0.2.5

### Patch Changes

- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [3917b35]
- Updated dependencies [c84b956]
  - @bitakit/core@0.2.9

## 0.2.4

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- Updated dependencies [4ccdd11]
  - @bitakit/core@0.2.6

## 0.2.3

### Patch Changes

- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
  - @bitakit/core@0.2.5
