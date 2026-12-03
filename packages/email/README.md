# @bitakit/email

![BitaKit Email. Define how your app sends email.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/email.webp)

The shared server-side email contract and its typed `emailService` key for BitaKit apps.
This package sends nothing itself. Nodemailer or another provider implements
`send({ to, subject, text?, html? })` and returns a message ID.
Auth plugins can then send email without importing a specific provider.
