---
'@bitakit/app-preferences': patch
---

A text, multi-line or number setting field keeps the typed entry when its save is refused. Since a setting shows its new value from the moment it is set (`@bitakit/core` 0.3.14), a refused save returned such a field to the stored value and the entry had to be typed again. These fields follow confirmed values only again: the entry stays for correction beside the reason, and Escape restores the stored value.
