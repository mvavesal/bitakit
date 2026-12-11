---
'@bitakit/core': patch
'@bitakit/ui': patch
---

`describeFields`: a field with a default is no longer optional (it always has a value), so forms
stop showing "(optional)" and an empty choice for it. An optional choice's empty item shows the
field's placeholder ("Any event") instead of "None" when it has one.
