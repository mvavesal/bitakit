# Data preview

The repository's test app: the preset `saas` of `@bitakit/create-app` (Shell, sign-in, organizations,
roles, settings, the app's database, jobs) plus a demo plugin, `reminders`, that brings its own
table and a job. It proves two things: plugin-owned tables (`@@person`, `@@owner`; the database
keeps each owner's rows apart) and that the preset runs. Every file of the preset is here
unchanged, except the home page (`node scripts/check-preset.mjs`).

```bash
npm run migrate --workspace data-preview   # creates the plugins' tables in .data/app.db (SQLite)
npm run dev --workspace data-preview       # http://127.0.0.1:3104
```

The app opens on the sign-in page. Create an account there, then an organization in the switcher at the top left.
Accounts live in `.data/auth.db`, which Better Auth creates at the first start; `.data/` is not
committed. `.env.local` (not committed) may hold `DATA_PREVIEW_PASSWORD=<a local test password>`
for the accounts you create while testing; nothing reads it.
