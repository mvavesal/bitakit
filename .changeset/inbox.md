---
'@bitakit/inbox': patch
'@bitakit/email': patch
---

New package `@bitakit/inbox`: notifications inside an app. Each person's notes in an
organization live in the plugin's own table; plugins bring topics as files
(`server/contributions/notification-topics/<name>.ts`, `defineNotificationTopic`) that fire
after a server operation or on an event; each person chooses per topic where they hear about it
(the setting `inbox.topics`, kept by `@bitakit/server-settings`); the email copy goes out as a
system email of `@bitakit/email`. Operations: `inbox.list`, `inbox.unread`, `inbox.read`,
`inbox.topics`. No screen yet.

`@bitakit/email`: the system emails service tells the app's own address (`address`), so a sender
can make a path of the app a full link.
