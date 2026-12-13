# @bitakit/email

![BitaKit Email. Define how your app sends email.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/email.webp)

The shared server-side email contract and its typed `emailService` key for BitaKit apps.
This package sends nothing itself. Nodemailer or another provider implements
`send({ to, subject, text?, html? })` and returns a message ID.
Auth plugins can then send email without importing a specific provider.

## System emails as files

What an app sends by itself (a sign-in link, an invitation, a reminder) is plain data that a
plugin brings as files:

```text
<plugin>/contributions/system-emails/<name>/email.json   what it is and which values a text may use
<plugin>/contributions/system-emails/<name>/en.json      what it says in English (required)
<plugin>/contributions/system-emails/<name>/de.json      … and in any other language
```

The id is the path: `<plugin>.<name>`. A text holds a subject and a few blocks (`heading`,
`text`, `button`, `code`, `note`, `list`, `image`) with `{{values}}`; it has no colours, no
logo and no footer. The look comes from the app.

Set `"opening": "centered"` in `email.json` for a personal introduction. Start each
language with a `heading`, optionally preceded by an `image`. These blocks replace the
logo and divider. For white button text, the centered layout adds a Gmail dark mode
fix that keeps the label readable as text. The plain URL and text version remain available.
If the filled blocks do not start with this sequence, the standard header stays in place.

One file in the app turns them on:

```ts
// src/server/services/system-emails.ts
import { defineSystemEmails } from '@bitakit/email/server';

export default defineSystemEmails({
  branding: { productName: 'My app', accentColor: '#1daa61' },
});
```

```ts
import { systemEmails } from '@bitakit/email/server';

await getService(services, systemEmails).send({
  id: 'notes.reminder',
  to: person.email,
  values: { name: person.name, link },
  locale: [person.locale],
});
```

`bitakit generate` lists the folders of the app, its plugin folders and its plugin packages in
`src/bitakit.gen.email.json`; the files are read at run time. A mistake in a file stops the
start with the file and the reason.

| Entry                          | Holds                                                                  |
| ------------------------------ | ---------------------------------------------------------------------- |
| `@bitakit/email`               | the send contract `emailService`                                       |
| `@bitakit/email/system-emails` | the file format, its checks and the filling of values (browser-safe)   |
| `@bitakit/email/layout`        | `mailLayout(...)`: one look, one function for previews and sent emails |
| `@bitakit/email/server`        | `defineSystemEmails`, the `systemEmails` service, the folder reader    |
