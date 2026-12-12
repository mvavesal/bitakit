# @bitakit/property-inspector

![BitaKit Property inspector. Edit the properties of anything.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/property-inspector.webp)

One inspector for the properties of any object: a schema description, validation, an editing
session with undo, and editors, sections, value types and validators that plugins add by file.

```tsx
import { PropertyInspector, InspectorProvider, plainKit } from '@bitakit/property-inspector/react';
```

See [AGENTS.md](./AGENTS.md) for the kinds a plugin can add and how a host gives the inspector
its own controls.
