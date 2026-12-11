---
'@bitakit/inbox': patch
---

The inbox gets its screens and places: the bell in the app bar, Settings › Organization ›
Notifications, and `PlaceNotifications` (`@bitakit/inbox/react`) for a place's own page. Apps with
places (KnightCMS's workspaces) name them with `addPlaces`; a `level: 'place'` topic reaches only
people who may open the place, is chosen per place (`inbox.places`) and shows only while the reader
may still open it. Topics may carry their group's title, sentence, page and order, and an icon.
`onNotified` hears who got new notes; `emails(send)` lets an app send the notification email its own
way; `checkInbox()` makes the bell look again at once (a realtime push). Texts in `locales/en.json`
and `locales/de.json` (`inbox.*`). The table `Notification` gains the column `place`.
