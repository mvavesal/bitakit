# Notifications

Each person's notes inside an organization: a bell in the app bar with what is new, and an email copy where a person wants one. Plugins bring their topics as files, and every person chooses per topic whether they hear about it in the app, by email or not at all.

![New notes in the bell](screenshots/01-bell-laptop.png)

## What you get

<!-- BEGIN:bitakit-provides -->

| What | Details |
| --- | --- |
| Pages | `/settings/inbox` |
| Settings | `inbox.topics`, `inbox.places` |
| Services | `inbox.reader` |
| Slots it fills | `app-bar.end` |
| Server operations | `inbox.list` (organization), `inbox.read` (organization), `inbox.topics` (user), `inbox.unread` (organization) |

<!-- END:bitakit-provides -->

## Set it up

Publish its operations in `bitakit.config.ts` (`server: { publish: ['inbox.*'] }`): the bell and the settings page call them from the browser. Email copies go out through the app's system emails (`@bitakit/email`) when the app has them.

## How to use it

1. Open the bell in the app bar: new notes come first, similar ones are grouped ("3 times").
2. Open a note to go to the page it is about; **Mark all as read** clears the count.
3. Open **Settings › Notifications** and switch each topic on or off, in the app and by email.

![Each person chooses what they hear about, in the app and by email](screenshots/05-choices-laptop.png)

## Extend it

A plugin adds a topic as a file, `server/contributions/notification-topics/<name>.ts`: its label, who hears about it (for example the organization's owners and admins) and when (an event or an operation). AI credits, for example, tells owners when credits run low.

## Good to know

- Every person reads only their own notes, inside the organization they are in.
- Without an email service, notes stay in the app; with one, the email copy uses the app's own email.
- Old notes stay until the app removes them: the service's `cleanup`, called from a schedule, removes notes not touched for 90 days (the default).
