# @bitakit/email — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/email`). To
> change the package itself, follow the repository's own AGENTS.md instead.

The server-side email contract: the typed `emailService` key with
`send({ to, subject, text?, html? })`, which resolves to a message ID. It sends nothing by
itself; a provider plugin such as `@bitakit/nodemailer` implements it.

## Use it

- Code that sends mail depends on the contract, not on a provider:
  `getService(services, emailService).send({ to, subject, text })`.
- Provide exactly one implementation on the server with `provides: emailService`.
- It runs on the server only; never import a provider into client code.

## Rules

- Sending needs a real, configured sender; tests use a fake service through `mountPlugin`'s
  `services` option.
- Never log recipients, subjects with personal data or message bodies.

## System emails as files

- An email a plugin sends by itself is a folder of JSON files, never code:
  `<plugin>/contributions/system-emails/<name>/email.json` (level, title, the values a text may
  use, `required`) and `<locale>.json` beside it (`subject`, `blocks`). `en.json` is required.
  The id is `<plugin>.<name>`. In a plugin package the folder lies in `dist/` (copy it at build).
- Blocks: `heading`, `text`, `button` (`href` is one `{{link}}` value or a fixed https address),
  `code`, `note`, `list`, `image`. `when` / `unless` leave a block out while a value is missing
  or given. `**words**` of the file are bold. A text has no colours, logo or footer.
- For a centered opening, put `"opening": "centered"` in the shared `email.json`. Begin each locale
  with an optional image followed by a heading. The layout replaces the logo and divider only
  for that sequence after conditions are resolved. Keep the greeting in the heading for
  readers who disable images. Omit the option for the standard header.
  The centered layout protects white button text from Gmail dark mode with two CSS blend
  layers. Keep the button label as text and retain the plain URL below it.
- Value kinds: `text`, `link` (http(s) only), `code`, `hours` (written out in the language),
  `date` (`YYYY-MM-DD`).
- Turn them on with one file, `src/server/services/system-emails.ts`:
  `export default defineSystemEmails({ branding: { productName, accentColor, … } })` from
  `@bitakit/email/server`. Send with
  `getService(services, systemEmails).send({ id, to, values, locale, branding?, scope? })`; it
  answers `null` when no source has the email. It needs an email provider (`emailService`).
- Run `bitakit generate` after adding a folder: it writes `src/bitakit.gen.email.json` (where
  the folders lie). Never edit that file. A host that ships only traced files must ship the
  folders and that list (Next.js: `outputFileTracingIncludes`).
- A database behind a settings page, or a smaller place's own version, is a source:
  `addSource({ id, list, find })`. It is asked before the folders and wins language by language.
- `@bitakit/email/layout` and `@bitakit/email/system-emails` are pure and browser-safe: a
  styling page previews with the very function the server sends with (`mailLayout(...)`).
  `@bitakit/email/server` is server only.
- The service key is `system-emails`, not `email.system`: a service cannot lie under `email`.
- Everything is escaped; a link is made only from an http(s) address; nothing is added for
  tracking. Never put HTML in a text file.
