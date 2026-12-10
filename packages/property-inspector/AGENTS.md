# @bitakit/property-inspector consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

One inspector for the properties of any object an app lets people edit: a block of an email, a
field of a form, a step of a workflow. The object's owner describes its properties (a schema and
a descriptor with sections); the inspector draws the editors, checks the values and keeps an
editing session with undo. Plugins add editors, sections, value types and validators by file.

The core is plain TypeScript (no React, no app): JSON paths, exact decimals, the schema
description, validation, the registry and the session. React lives in
`@bitakit/property-inspector/react`.

## A plugin adds parts by file

| Folder in a plugin                     | Helper                     | What it adds                    |
| -------------------------------------- | -------------------------- | ------------------------------- |
| `contributions/inspectors/`            | `defineInspector`          | how one kind of object is shown |
| `contributions/inspector-sections/`    | `defineInspectorSection`   | a section others can place      |
| `contributions/inspector-editors/`     | `defineInspectorEditor`    | an editor for a value type      |
| `contributions/inspector-value-types/` | `defineInspectorValueType` | a value type and its checks     |
| `contributions/inspector-validators/`  | `defineInspectorValidator` | a named check                   |

The id is `<plugin>.<file name>`. When the plugin is switched off its parts leave: its editors
fall back to compatible defaults and stored values stay untouched. Two plugins that replace the
same editor without saying which wins stop the start, by name.

## Drawing it

```tsx
import { InspectorProvider, PropertyInspector, plainKit } from '@bitakit/property-inspector/react';
```

The host hands the inspector a kit (`InspectorKit`): its own inputs, switches and selects, so the
inspector looks like the rest of the app. `plainKit` is a kit of plain HTML controls to start with.

An app built on `@bitakit/ui` needs neither: `@bitakit/property-inspector/standard` brings
`standardInspectorKit` (the app's own inputs, switches, selects and tooltips) and
`StandardInspectorProvider`, which also reads the registry, the open inspectors and the property
tools for you:

```tsx
import { StandardInspectorProvider } from '@bitakit/property-inspector/standard';

<StandardInspectorProvider locale="en">
  {/* … <PropertyInspector /> … */}
</StandardInspectorProvider>;
```

Its number, colour and date controls are simple ones; a host with richer ones passes
`kit={{ ...standardInspectorKit, NumberInput, ColorInput, DateInput }}`.

## Services and slot

- `property-inspector.registry` (`inspectorRegistry`): the app's one registry.
- `property-inspector.open` (`openInspectors`): the inspectors on screen, for helpers outside them.
- Slot `property-inspector.property-tools`: actions drawn as small buttons beside a property's label.

## Styles

The package's `styles.css` only lets the app's stylesheet see the classes the inspector uses. An
app that installs the package gets it through the generated stylesheet.

## Open points

- `ObjectRef` still carries `workspaceId` (from the app it was built in); an app without
  workspaces passes an empty text.
- The texts are German and English (`inspectorTexts`); other languages come from the host's kit.
