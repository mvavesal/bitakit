---
'@bitakit/marketplace': patch
---

Show every item's type: a Package (`build` kind, code that needs installation) or a Download
(`in-app` kind, installed while the app runs). Cards carry an `ItemTypeBadge`, lists
filter and count by type (`installWay`, `facets.installWays`) and search finds the type's name;
`installWays` and `installWayIds` export the labels and ids. A package shows its npm command
instead of a "Not available here" state. The new config `catalog.packages: false` leaves packages
out of an app's lists, for apps whose people cannot build them such as a shared cloud; `/v1/items`
takes it as `packages=false`.

The item page is calmer: its facts sit beside the README in plain sections (About, Categories,
Requirements, Versions) instead of cards, product ranges read as versions (`0.1.0 – 0.x`), and the
new `listHref` prop links its categories to the filtered list.

Products may name their own plugins in the profile (`plugins`: `id`, `name`, optional `summary`
and https `docs`), so an item's requirements show names, summaries and documentation links
(`RequiredPlugin`); listings take an optional https `docs` link, shown as a Documentation button.
The item page shows the publisher's trust beside the title (`TrustBadge`, Official or Community).
