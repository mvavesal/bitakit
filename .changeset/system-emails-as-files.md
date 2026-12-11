---
'@bitakit/email': patch
---

System emails as files. A plugin brings what the app sends by itself as plain data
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
