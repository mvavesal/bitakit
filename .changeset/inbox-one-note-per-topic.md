---
'@bitakit/inbox': patch
---

Two notification topics of the same event no longer write each note twice: an event runs each topic once. Before, every topic's listener ran all topics of that event, so N topics wrote N copies.
