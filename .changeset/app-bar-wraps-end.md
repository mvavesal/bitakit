---
'@bitakit/ui': patch
---

`AppBar` no longer lets its end cover its start on narrow screens. Below `lg` the bar is one
wrapping row: `left` keeps the width of its controls and `right` moves to a line of its own when
both do not fit, wrapping its controls there. From `lg` the three-column layout is unchanged.
