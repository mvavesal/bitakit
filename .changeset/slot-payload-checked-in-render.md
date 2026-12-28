---
'@bitakit/ui': patch
---

A slot's payload is checked in the render that brings it when its schema answers at once. Until now every new payload left the outlet without one for a moment: its contributions were unmounted and mounted again, so their own state was lost and the fallback flashed, on every change of the payload (a sidebar that passes the current path did this on every page change). The server render and the render that hydrates its HTML check nothing, as before: the server sends the outlet's fallback and the contributions follow right after hydration. A payload that does not pass is reported one commit later, as before, so a payload that an effect of the same render completes (the signed-in person, a measured size) never shows as a failure. An outlet without a payload schema is not rendered a second time after hydration. A schema that answers later behaves as before; finding out that it does costs one more call, once per schema.
