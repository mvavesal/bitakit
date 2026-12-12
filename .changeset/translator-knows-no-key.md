---
'@bitakit/core': patch
---

Without a translation plugin the runtime's translator says it knows no key (`has()` is false), so a screen that asks first shows its own English words. Before, it said yes to every key and Notifications showed keys like `inbox.topics.<id>.label` in an app without translations.
