# @bitakit/inbox consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

Notifications inside an app: each person's notes in an organization (the bell), the topics
plugins bring as files, and each person's choice of where they hear about a topic (in the app, by
email, both, or not at all). The plugin a note is about declares the topic; nothing else in the
app calls the inbox for it.

Not the Shell's `notifications` service: that one shows a short message on the screen now
(`show(message)`), to the person who is looking. The inbox keeps notes for people who are not.

## Composition

Install the package beside `@bitakit/data`. Discovery installs the plugin (ID `inbox`) from the
package metadata and with it the file kind `notification-topics`. The plugin brings its table
`Notification`: run `npx bitakit-data migrate` after installing it.
`npx bitakit setup @bitakit/inbox` lets the browser call its operations
(`server: { publish: ['inbox.*'] }` in `bitakit.config.ts`); an app created with the package has
it.

Two neighbours are used when the app has them, and are not required:

- `@bitakit/server-settings` keeps each person's choices (the setting `inbox.topics`). Without it
  everyone gets every topic's default.
- `@bitakit/email` system emails (`src/server/services/system-emails.ts`) send the email copy,
  as the email `inbox.notification` of this package. The inbox also needs to know people's
  addresses: `@bitakit/better-auth/data` tells it (and names the audiences
  `organization-members` and `organization-managers`); another sign-in calls
  `getService(services, inbox).people(...)` and `.audience(...)` itself.

## A topic is a file

`server/contributions/notification-topics/<name>.ts` in a plugin, default export
`defineNotificationTopic`. Its id is `<plugin>.<file>` (`notes.shared`).

```ts
import { defineNotificationTopic } from '@bitakit/inbox';

export default defineNotificationTopic({
  label: 'A note was shared',
  description: 'A member shared a note with the organization.',
  defaults: ['app'], // [] = off until a person switches it on
  tone: 'info',
  on: { operation: 'notes.share' }, // or { event: 'notes.shared' }
  build: ({ ctx, input }) =>
    ctx?.organization
      ? {
          organizationId: ctx.organization.id,
          recipients: 'organization-managers', // or user ids
          skip: ctx.user?.id, // never the person who acted
          title: { text: '{name} shared a note', key: 'notes.shared.title', values: { name } },
          link: '/notes/42',
          groupKey: 'notes.shared', // repeats fold into one unread note with a count
        }
      : null,
});
```

- `on: { operation }` fires after that server operation succeeded; the fact carries its `input`,
  `result` and `ctx`. Only an operation with `access: 'organization'` (or a permission) has
  `ctx.organization`; a `user` operation does not.
- `on: { event }` fires on an event of the app; the fact carries its `data`, which must name the
  organization.
- `build` answers one note, several, or `null`. A topic that throws is logged by its id; the
  operation it watched is never undone.
- A text is `{ text, key?, values? }`: `text` is English with `{name}` places, `key` the same
  text in the app's translations. Emails use the English text.
- `link` is a path inside the app. Anything else is dropped.
- Recipients come from verified membership: user ids the server found, or a named audience.
  Never ids from a request's input.

## From code

```ts
import { inbox } from '@bitakit/inbox';

await getService(services, inbox).notify({ organizationId, recipients: [userId], title: 'Done' });
```

Without `topic` a note goes to the app only. `dispatch(trigger, fact)` hands a fact to the topics
that wait for it; a host that watches its own services calls it with `{ service, method }`.

## Reading

Operations, for a member in the organization they have open (their own notes, nobody else's):
`inbox.list` (`{ filter: 'all' | 'unread', page, pageSize }`), `inbox.unread`, `inbox.read`
(`{ ids }` or `{ all: true }`) and `inbox.topics` (what the settings page shows). A person's
choices are the setting `inbox.topics`: topic id → `['app']`, `['email']`, both or `[]`.

## Screens

- The bell, in the Shell's app bar (`app-bar.end`), for a signed-in person inside an
  organization: the unread number (every minute, when the window comes back, and at once when the
  app calls `checkInbox()` from `@bitakit/inbox/react`, say on a realtime push), Unread / All by day, a note opens its link and counts as
  read. A new note shows a toast through the Shell's `notifications`.
- Settings › Organization › Notifications: the organization topics, one card per group with In app
  and Email.
- `PlaceNotifications` from `@bitakit/inbox/react`: a place's own page (one switch for the whole
  place, a search, its topics). The app puts it on its place's page:
  `<PlaceNotifications place={workspace.id} navigation="my-app.workspace" />`.

Texts have keys (`inbox.*`): English and German come with the package
(`@bitakit/inbox/locales/<language>.json`), the code has English. A topic's are
`inbox.topics.<id>.label` and `.description`, a group's `inbox.sections.<section>` and
`inbox.sectionTexts.<section>`. A note's value written `@key` is itself a text of the app's
translations. Add `@bitakit/inbox/styles.css`
to the app's styles (the Shell lists it for you).

## Places

An app whose organizations hold places (KnightCMS: workspaces) names them once:

```ts
getService(services, inbox).addPlaces({
  noun: 'workspace',
  open: ({ organizationId, personId }) => …, // the places this person may open now
  members: ({ organizationId, place }) => …, // everyone who may open it now
  link: (place, link) => `/workspaces/open?workspace=${place}&next=${encodeURIComponent(link)}`,
});
```

A topic with `level: 'place'` is about something inside one place; its notes carry `place`. Such
a note reaches only people who may open that place now (however they were named), each person
chooses its topics per place (the setting `inbox.places`: place id → `{ off?, topics? }`), and the
bell shows it only while the reader may still open the place. Its email names the place in
`scope`, so the app may style it like the place. Organization topics stay on the organization's
page; nothing is inherited between the two. `onNotified(listener)` hears who got new notes in the
app (a live bell).

Email goes out as the system email `inbox.notification` (`@bitakit/email`'s system emails). An
app that sends mail its own way says so once: `emails((email) => …)` gets the values, the in-app
path, the person's language, the scope (with the place) and the note's `sender`.

## Limits

- `cleanup(days)` removes notes not touched for 90 days; nothing calls it by itself. Call it
  from a scheduled task.
- Names and titles only in a note: never the content it is about, never a secret.
