---
'@bitakit/core': patch
---

A setting shows its new value from the moment it is set. Until now `value` changed only after the storage had confirmed the write, so every control bound to a setting felt as slow as the network. `pending` still says that the write is on its way, a failed write returns to the stored value and sets `error`, and newer values wait their turn as before. A value whose write is still on its way is not kept when the person signs out or changes.
