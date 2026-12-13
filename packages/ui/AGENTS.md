# @bitakit/ui — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/ui`). To
> change the package itself, follow the repository's own AGENTS.md instead.

React bindings for the BitaKit runtime, plus the optional standard components
(`@bitakit/ui/components`, shadcn/Radix Vega) and the central theme (`@bitakit/ui/theme.css`).
`define*` helpers come from `@bitakit/core`, never from this package. The app skill
`bitakit-app-development` has the recipes; this is the map of the bindings.

## Bindings

| Need                            | Use                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| Run an Action from a control    | `<Action id input><Button /></Action>`, `ActionButton`, `ActionLink`                  |
| A custom control for an Action  | `useAction(id, input?)` with `props()`, `linkProps()`, `menuItemProps()`              |
| Show service state              | `useServiceState(name, selector, fallback)`; `useService(name)`                       |
| Read or change a setting        | `useSetting(key)` → `{ value, set, reset, disabled, ... }`                            |
| React to an event while mounted | `useEvent(name, handler)`                                                             |
| Render a slot                   | `<PluginSlot name payload fallback>{children}</PluginSlot>`, `useSlot(name, options)` |
| Navigation built from Actions   | `useNavigation(slot)`                                                                 |
| Translate in React              | `useTranslation()`                                                                    |
| A contribution's props          | `SlotProps<'slot.id'>` → `{ payload, children }`                                      |

A link Action inside a Radix menu item (`<DropdownMenuItem asChild><a {...linkProps()}>`)
routes on the client and cancels the click, so the menu does not see a selection: control
its `open` state and close it with `linkProps({ onExecuted: () => setOpen(false) })`.
`StandardActionMenu` does this already.

An Action's `badge` (a count or short text) is on every control as `control.badge`. The standard
renderers (`StandardActionMenu`, `ActionSidebarNavigation`, `ActionNavigationMenu`, Shell's
navigation and toolbar) show it after the title; a custom renderer adds
`<ActionBadge badge={control.badge} />` from `@bitakit/ui/components`, which renders nothing for
`undefined`, `''` or `0`. `<Action>` with an empty child shows only the icon and title.

`PluginSlot`: `fallback` renders when nothing is placed and replaces a failing occupant of a
`single` slot; `children` are passed to the occupant (a layout wraps the page).
`useSlot(name).diagnostics` explains an empty outlet (`reason`, `excluded`, `candidates`).

## Components and theme

Import standard components from `@bitakit/ui/components` (`Button`, `Input`, `Card`, `Item`,
`Field`, `Badge`, `Skeleton`, `PageHeader`, `Dialog`, `DropdownMenu`, `Sheet`, `Carousel`,
`ButtonGroup`, `InputGroup`, `Empty`, ...). Style with the theme tokens (`text-muted-foreground`,
`bg-card`) and layout utilities; no local colors, radii or a second component library. A split
button is a `ButtonGroup` of the action, a `ButtonGroupSeparator` and a `DropdownMenu` trigger;
`DialogContent` has the sizes `default`, `wide` and `full` (nearly the whole screen, for pictures
at full size); a `Carousel` moves with the mouse wheel and trackpad along its axis (Shift and the
wheel on a plain mouse) as well as by dragging, its arrows and arrow keys, so never add wheel
handling of your own;
an input with an icon or button inside its border is an `InputGroup` (`InputGroupInput` and an
`InputGroupAddon`), never an icon positioned over an `Input`. A place with nothing to show (no
results, nothing yet, an error) is an `Empty` (`EmptyHeader`, `EmptyMedia variant="icon"`,
`EmptyTitle`, `EmptyDescription`, `EmptyContent` for its action), never a bare line of muted
text; the theme frames it. `PageHeader` takes an optional decorative `icon` beside its title.
`AppBar` (`left`, `center`, `right`, `bottom`) never lets one side cover the other: below `lg`
`right` moves to a line of its own when it does not fit beside the controls in `left`.
A selected choice (choice card, pressed toggle) uses the theme's one selected state,
`bg-selected` and `border-selected-border` (`--selected`, `--selected-border`); an app theme
changes those two tokens, never a component.
The current sidebar and navbar link uses `aria-current="page"`. The central theme adds its
lower-edge light. Keep this marker on the link and leave ordinary buttons unchanged.

Shared screen parts, also from `@bitakit/ui/components` (use these before building a variant):

- **Choices:** `Segmented` (a few options in a track; pass the value type, `<Segmented<View> …>`),
  `Tabs`, `Select`, `Switch`, `ChoiceList` (one of a few, as a list or cards), `Textarea`.
- **Messages and status:** `AlertMessage` (`tone` neutral, info, success, warning or error; optional
  `title`, `details`, `action`, `onDismiss`) and its quiet form `Notice`; `HelpHint` (an info mark
  with a tooltip); `StatusChip` (a tone and a word, `pulse` while something runs); `StatusDot`;
  `Spinner`. The tones come from the theme (`--alert-*`); a part never sets a colour of its own.
- **Details:** `DetailsSection` (title, icon, `aside`, `collapsible`), `DetailsList` and
  `DetailsItem` for a read-mostly panel: sections under each other, facts as label and value.
- **Side panel:** `SidePanel` (`open`, `onOpenChange`, `title`, `description`, `footer`) opens over
  the page from the right, as a bottom sheet on phones; `docked` puts it beside the page, which
  gives way (the rules are in the theme). Details and forms that belong to a list open here, not
  in a dialog.
- **Small things:** `CopyField`, `CopyValue` and `CopyButton`; `Popover` (modal by default, so it
  works inside a side panel), `HoverCard`, `Accordion`, `Collapsible`, `ScrollArea`, `Table`,
  `ResizablePanelGroup`.

Their own texts (Close, Copy, Show more) are in this package's `locales`, like the dialog's.

**A designer screen** (a canvas with a toolbar and a properties panel beside it) is built from
`@bitakit/ui/designer`, an entry of its own so other screens do not load drag and drop:
`DesignerFrame` (toolbar, canvas, a resizable properties panel that becomes a drawer on narrow
screens, full screen; `useDesignerProperties()` and `useDesignerFullscreenToggle()` inside it),
`DesignerToolbar`, `DesignerPropertyPanel` and `DesignerPropertyHead`, `SelectionFrame` (the
outline of the selected thing), `DesignerFloatingToolbar`, `DesignerInsertButton`, and `Sortable`,
`SortableItem`, `SortableItemHandle`, `SortableOverlay` for reordering by drag and drop. Cards and
list frames share one look: `cardSurface` and `cardInteractive` from `@bitakit/ui/components`
(class names, for browser-side code).

## Testing

`renderWithBitaKit(element, { plugins, config, services })` from `@bitakit/ui/testing` mounts the
provider in an existing DOM test setup (jsdom); it installs none.

## Rules

- Bind operations to Actions; do not call service methods from `onClick` (guards, pending
  state, confirmation and messages would be lost).
- Do not copy service state into `useState`; select it with `useServiceState`.
- Do not nest a second `ActionProvider` or runtime provider; the generated `BitaKitProvider`
  owns the one runtime.

## Identifier references

Action, event, service, setting and slot string bindings accept unambiguous case-insensitive
references while keeping existing exact identifiers and payload/value checks. Exact case-only
registrations remain separate; ambiguous non-exact names throw. Generated namespace properties
keep their declared TypeScript spelling. Do not lowercase IDs in renderers or copy runtime
snapshots into a second lookup table.

Plugin-management confirmations and generated settings labels use canonical metadata.title before legacy metadata.name. Host translations and explicit settings section titles retain precedence; unnamed application settings keep their General fallback.
