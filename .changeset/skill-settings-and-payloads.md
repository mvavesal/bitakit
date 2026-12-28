---
'@bitakit/cli': patch
---

The app development skill's references say how settings and slot payloads behave since this release. A setting shows its new value from the moment it is set, so a control that should stay usable while a write is on its way binds `disabled` to `!ready || !writable`. A slot's payload schema that answers at once keeps the contributions mounted while the payload changes.
