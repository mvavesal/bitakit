---
'@bitakit/marketplace': patch
---

Item pages: the related row shows as many cards as its own width fits, like `ItemGrid` (one, two
from 32rem, three from 56rem), so beside a sidebar the cards no longer shrink until their names
are cut off. Both sideways rows (related items and the preview) leave room for a card's border,
focus ring and shadow at their edges, so the first and last card are no longer cut while they
still line up with the column. The way back at the top sits on the text's edge instead of
indented by its icon's padding.
