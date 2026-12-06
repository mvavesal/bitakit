---
'@bitakit/marketplace': patch
---

Marketplace item page: one main button that follows the install state (Install, Update, or Uninstall once the item is installed and current) instead of the split button; the rarer actions (Download file, a package's npm command and page, Uninstall beside Update) sit in a "…" menu at its left. An installed item says so beside its publisher line. The Community badge is a soft tint of the app's colour and the Installed badge is green. An item without a picture shows a generic parcel illustration (`CoverPlaceholder`, exported from `@bitakit/marketplace/ui`) on its card, and README headings stay below the page's section titles with a readable line length.

The item page shows what must be there first ("Requirements": needed plugins, what the app still misses) and the listing's setup steps ("Setup", numbered when there are several) as two sections, each one column at the README's line length with the text centred beside its tile. Each chip has its own soft colour, so no two kinds look alike on a card: Featured violet, Instant amber (the central `warning` tint), Package sky, Installed green with a tick, Update available the app's colour, Needs setup rose (`chip-tones.ts`). The placeholder sits on a warm, subtle gradient: the front parcel takes the app's colour, two same-size warm parcels stand behind it.
