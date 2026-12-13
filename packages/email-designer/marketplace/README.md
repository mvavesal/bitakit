# Email designer

Design the emails your app sends from blocks on a canvas: headings, text, pictures, buttons, columns, header and footer. Each email keeps its drafts, versions and languages, and goes out only once it is published.

![Designing an email from blocks](screenshots/01-designer-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/email-designer`, `/email-designer/[id]` |
| Actions | `email-designer.open` (Emails) |
| Services | `email-designer.catalog`, `email-designer.emails` |
| Slots it offers | `email-designer.editor`, `email-designer.list` |
| Agent skills | `bitakit-email-designer` — Build and preview BitaKit email templates, blocks and translations in @bitakit/email-designer. Check delivery prerequisites when a designed email cannot be sent. |
| Server operations | `email-designer.documents.archive` (emails: edit), `email-designer.documents.create` (emails: edit), `email-designer.documents.get` (emails: read), `email-designer.documents.history` (emails: read), `email-designer.documents.list` (emails: read), `email-designer.documents.publish` (emails: publish), `email-designer.documents.restore` (emails: edit), `email-designer.documents.save` (emails: edit), `email-designer.preview` (emails: read), `email-designer.render` (emails: read), `email-designer.send` (emails: send) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations in `bitakit.config.ts` (`server: { publish: ['email-designer.*'] }`): the list and the designer call them from the browser, and an app or a plugin sends a published email through `email-designer.send`. Emails go out through the app's email provider (`@bitakit/email`).

## How to use it

1. Open **Emails** and start a new email from a starting design, or open an existing one.
2. Add blocks, change their text and look in the inspector, and see the email on a phone, a tablet and a desktop.
3. Use placeholders such as `{{customer.name}}` where a value is filled in when the email is sent.
4. Save drafts as you go, and **Publish** when the email is ready; earlier versions can be restored.

![Drafts and published emails](screenshots/05-emails-laptop.png)

## Permissions

- `emails` (read): see the emails.
- `emails` (edit): change drafts.
- `emails` (publish): publish a version.
- `emails` (send): send an email.

## Extend it

Plugins bring their own blocks and starting emails as files; the designer's list and editor have slots for more buttons. Rendering to HTML and sending are services other plugins can call.

## Good to know

- Six starting designs come with it: welcome, receipt, product news, editorial, celebration and a minimal one.
- A header and a footer can be shared by every email: change them once and every email that uses them follows.
