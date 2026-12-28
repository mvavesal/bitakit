---
'@bitakit/core': patch
---

A setting shows its new value from the moment it is set. Until now `value` changed only after the storage had confirmed the write, so every control bound to a setting felt as slow as the network. `pending` still says that the write is on its way, a failed write returns to the stored value and sets `error`, and newer values wait their turn as before. A value whose write is still on its way is not kept when the person signs out or changes. A control that keeps its own draft, such as a text field that saves when it is left, follows `value` only while `pending` is false, so an entry whose save was refused stays visible for correction: the fields of `@bitakit/app-preferences` do so from 0.3.7, to be taken together with this version.
