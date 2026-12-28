# @bitakit/ui

## 0.3.11

### Patch Changes

- 079f607: An app with many plugins starts much faster in the browser. Until now every step of the start (a plugin getting ready, an Action registered, a contribution attached) compared names with every registered name and computed every slot and every attachment again, so twice the plugins took about seven times as long: 80 plugins needed 2.7 s of script time before the first screen could load its data. Now a name is looked up directly, the slot registry computes only what a change touched, and the same 80 plugins start in about 25 ms (160 plugins: 23 s before, 0.1 s now). Reading whether a plugin is ready and reading a slot no longer cost more in a larger app. The runtime controller, through which every React app starts, published its snapshot by comparing every plugin with every other one on each lifecycle change; it looks each plugin up directly now and keeps the entry of a plugin that did not change. Taken alone, on top of the changes above, that comparison made a start with 320 plugins take 2.2 s through the controller; it takes 0.1 s now, about two thirds more than the bare runtime. The slot registry stays in step in two rare moments it now handles on purpose: an Action shown under another spelling of its ID leaves its slot the moment the Action loses its name, and a slot that is declared again takes up an attachment that was made while its earlier declaration was being removed.

  `useRuntimeInventory({ live: false })` and `observeRuntimeInventory(runtime, { live: false })` read the declarations alone: `live` stays `null` and the snapshot changes when plugins are added, removed or switched, not on every event of the start. The marketplace's updates provider, which is mounted for the whole app, reads the inventory this way; before, it rebuilt the whole inventory on each of those events. The marketplace gets this with `@bitakit/ui` 0.3.11 or newer; with an older one it reads the full inventory as before.

- 93b22f7: A slot's payload is checked in the render that brings it when its schema answers at once. Until now every new payload left the outlet without one for a moment: its contributions were unmounted and mounted again, so their own state was lost and the fallback flashed, on every change of the payload (a sidebar that passes the current path did this on every page change). The server render and the render that hydrates its HTML check nothing, as before: the server sends the outlet's fallback and the contributions follow right after hydration. A payload that does not pass is reported one commit later, as before, so a payload that an effect of the same render completes, also through a promise that has already resolved (the signed-in person, a measured size), never shows as a failure, also when the same incomplete value comes back later. One that is completed later still (a timer, a request) shows the failure in between, as before. A schema that answers later behaves as before; finding out that it does costs one more call, once per schema.
- Updated dependencies [079f607]
- Updated dependencies [a2ee34d]
- Updated dependencies [b07d4bc]
  - @bitakit/core@0.3.14

## 0.3.10

### Patch Changes

- e4a43f1: Add a subtle lower-edge light to the current sidebar, settings and navbar links. It fades in white in light mode and soft amber in dark mode. Preserve existing button finishes and respect reduced motion and forced colors.

## 0.3.9

### Patch Changes

- ecbbdab: A message box's actions (`AlertMessage` `action`, `AlertAction`) now sit under the text and wrap, and move beside it only in a page-wide box (container `@2xl` instead of `@sm`). In side panels and dialogs, several buttons beside the text squeezed it into a narrow column.

## 0.3.8

### Patch Changes

- 3992c8f: `@bitakit/ai` is new: the app's connection to AI models (OpenRouter or OpenAI-compatible) and one
  place every model call goes through – gates before it, one record of its tokens after it (table
  `AiCall`). Settings › Organization › AI: the models the organization offers and its default, and
  usage per day, person, model and place.

  `@bitakit/ai-credits` is new: one balance per organization that model calls use up (append-only
  ledger `AiCredit`), monthly limits per person and place (`AiCreditLimit`), packs sold through
  `@bitakit/billing`, notes to owners and admins when credits run low or out (`@bitakit/inbox`), and
  the plan feature `ai-credits` (`@bitakit/plans`). Price, allow and level are chains other plugins
  wrap. Settings › Organization › AI credits.

  `@bitakit/ui`: `Progress` takes a `tone`; new `BarChart` and `StatTiles`.

  `@bitakit/billing`: `ready()` says whether payments are set up; the package ships `styles.css`
  so its screens' classes are generated in any app.

- daf2f1c: The app bar follows its own width instead of the window's. Beside a docked assistant the bar is
  narrower than the screen: it grew to two or three rows (search, sidebar button and AI button on
  lines of their own). Now the bar is a size container (`@container/app-bar`); its three columns
  start at 64rem of its own width, and the quick search trigger turns into its icon square below
  28rem of it (`@max-md/app-bar:…`), as it already did on phones. A docked side panel's title stays
  on its one line and ends in "…" instead of breaking inside a word.
- 5296324: `@bitakit/assistant` is new: a chat beside every page (button in `app-bar.end`, a docked panel, a
  full sheet on phones). It answers with the app's own exposed operations as tools and acts as the
  signed-in person: reading operations (`type: 'query'`) run, every other one waits for the person's
  Allow. Plugins offer operations through `assistant.tools`; the app adds or removes them in
  `configOverrides.assistant.tools`. Each person keeps their chats per organization (table
  `AssistantChat`). Model calls go through `@bitakit/ai` (gates, usage, credits). The app adds one
  route: `export const { POST } = assistantHandler(server)` from `@bitakit/assistant/route`.
  `useAssistantScreen(details)` and `useAssistant()` come from `@bitakit/assistant/react`.

  `@bitakit/ui`: new `PromptBox`, `ReplyText` (with `replyBlocks`) and `CodeBlock` in
  `@bitakit/ui/components`. `ConfirmDialog` uses `request.confirm` as the confirming button's words.
  `SidePanel` hides its full-screen toggle on phones when `phoneFull` already fills the screen.

  `@bitakit/core`: `Confirmation` takes an optional `confirm`, the confirming button's words.

  `@bitakit/ai`, `@bitakit/ai-credits`, `@bitakit/inbox`: their reading operations have titles,
  descriptions and `type: 'query'`, and are offered to the assistant when it is installed
  (`ai.usage`, `ai-credits.overview`, `ai-credits.meter`, `inbox.list`, `inbox.unread`).

- 2443a26: `BackLink` in `@bitakit/ui/components`: the small "← All …" link above a page's title, a ghost
  button with the router's link (`as={Link}`). The email designer uses it instead of its own link.
  The Emails list is a plain table like the other lists, and an empty list shows its "New email"
  button once, in the header.
- cef1c4c: Looks come from the shared parts only. `PromptBox` is an `InputGroup` with the new
  `InputGroupTextarea`, so its corners, border, focus ring and sizes are the theme's field look. An
  `Item` rendered as a button reacts on hover like one rendered as a link. `ReplyText` draws tables
  with `Table` and inline code without a size of its own; `CodeBlock`'s Copy is a plain ghost button.
  The assistant's welcome, starter questions, messages, steps, approval card and history are `Empty`,
  `Item`, `StatusChip` and `Card`. The AI and AI credits pages drop their own frames and heights.

  `@bitakit/shell`: what the app puts into the sidebar's header and footer (the brand, the account
  menu) is never wider than the sidebar, so a long organization name or email ends in "…" instead of
  running out of the frame.

- 49fcc49: One way to turn a zod object into the fields of a form. `describeFields(schema)` in `@bitakit/core`
  reads each key's kind (text, long text, number, switch, choice), label, description, placeholder,
  choices, default and whether it is secret or optional from the schema and its `.meta()`;
  `readableName(key)` gives a label for a key without one (`webhookSecret` → "Webhook secret",
  `apiKey` → "API key"). `DescribedFields` in `@bitakit/ui/components` draws those fields with the
  shared field parts. Integrations use both: the keys of a service and each action's input fields
  (`registry()` now carries `fields` per action).
- 2d4a610: The email designer brings its screens: `/email-designer` (list, new email from a starting email)
  and `/email-designer/<id>` (canvas, properties, save, publish, preview, test send, archive), with
  the action `email-designer.open` and the client service `email-designer.emails`. Each screen is a
  replaceable part: one file `ui/slots/email-designer.list.tsx` or `email-designer.editor.tsx` in the
  app or a plugin replaces it. `@bitakit/email-designer/standard` exports the screens and the
  standard designer kit; `documents.create` and `documents.get` take the default language when none
  is given; `EmailDesigner` has `keepComponents`.

  `@bitakit/ui/designer` is new: the designer frame, toolbar, properties panel, selection frame,
  floating toolbar, insert button and `Sortable` (moved from KnightCMS), and `cardSurface` /
  `cardInteractive` in `@bitakit/ui/components`. `@bitakit/property-inspector/standard` is new: an
  inspector kit drawn with `@bitakit/ui` and `StandardInspectorProvider`.

- 2443a26: `describeFields`: a field with a default is no longer optional (it always has a value), so forms
  stop showing "(optional)" and an empty choice for it. An optional choice's empty item shows the
  field's placeholder ("Any event") instead of "None" when it has one.
- 220eb39: `Table` gets `framed` for a list that stands on a page: the card frame, a muted header band,
  comfortable rows and padding inside the frame. Plain tables keep their outer columns in line with
  the text around them. The workflows, runs and emails lists use the framed look.
- 49fcc49: `InputGroupClearButton` empties a search field and keeps the focus in it. `PageHeader` takes
  `level` (2 for a part that a host frame already titles) and `showTitle={false}` (the host shows the
  title; only the actions stay), so screens inside Settings use the shared header too.
- Updated dependencies [5296324]
- Updated dependencies [49fcc49]
- Updated dependencies [2443a26]
  - @bitakit/core@0.3.10

## 0.3.7

### Patch Changes

- 596fba7: Item pages: a picture of the preview row or the README opens at the size of the screen
  (`PictureViewer`, on the shared `Dialog`'s new `size="full"`), with the other pictures an arrow
  away, and closing it returns focus to the picture that opened it; the preview row shows each
  picture whole instead of cropping it. READMEs render GitHub's Markdown additions such as tables.
  `ItemDetail` takes `report`, a control at the end of the Information section, and `related`, a
  last section with up to ten cards of items like this one in a row that scrolls sideways, and
  "See all". Once the head has scrolled away, a bar of frosted glass stays at the top with the way
  back, the item's name and its main button. Every `Carousel` moves with the mouse wheel and
  trackpad along its axis (Embla's wheel gestures plugin).

## 0.3.6

### Patch Changes

- 4937e8e: A settings section can be hidden from people who should not see it: `defineSettings(…, { visible })` takes `false` or a function of `{ services }` (type `SettingsSectionContext`) that re-runs when a service store it reads changes, and additional pages in `ui/settings/page.tsx` follow their plugin's rule unless they set their own. App Preferences gives the rule to the section's navigation Action, so the navigation and Quick Search hide it, and the new `useSettingsSections()` reads that Action, so the settings search, the base path and the page at the section's URL (which then reads as unavailable) agree. A rule that throws, or a rule without its Action, hides the section. Like an Action's `visible`, it shapes the UI only; the settings storage and the server still decide who may read or change the values. Until App Preferences has started (the server render, the first frames, a restart), a section whose rule has no answer yet renders nothing at its URL and at the base path instead of reading as unavailable. The settings catalog (`SettingsCatalogSection.visible`) carries the declared rule, and the app skill's settings reference describes `visible`.
- Updated dependencies [4937e8e]
  - @bitakit/core@0.3.9

## 0.3.5

### Patch Changes

- 6b6e77b: `useCurrentPage()` is typed as Core's `FoundPluginPage`: its `layout` is the one family the page renders in,
  also for a page whose `layout` lists several (the first one the app has).
- Updated dependencies [6b6e77b]
  - @bitakit/core@0.3.8

## 0.3.4

### Patch Changes

- 8187dde: Actions take an optional `badge`: a count or short text after the title, such as unread messages
  or available updates. Like `title` or `enabled` it is a value or a function of
  `{ input, services, config, settings, app }` that re-runs when a store or setting it reads
  changes; it is never translated, and a server Action with `badge` fails like the other
  client-only fields (Core at startup, discovery at generation).

  `useAction`, `useSlot` and `useNavigation` controls carry `badge`. `@bitakit/ui/components` adds
  `ActionBadge` (and `hasActionBadge`), the secondary `Badge` that renders nothing for `undefined`,
  `''` or `0`; `StandardActionMenu`, `ActionSidebarNavigation` and `ActionNavigationMenu` show it
  after the title. `<Action>` with an empty child still renders only the icon and the title. Shell
  shows the badge on navigation entries (at the row's end in the sidebar, beside the title in the
  navigation bar and its phone drawer) and on toolbar Actions. The app skill's Action recipe
  documents the field.

- 4039515: `AppBar` no longer lets its end cover its start on narrow screens. Below `lg` the bar is one
  wrapping row: `left` keeps the width of its controls and `right` moves to a line of its own when
  both do not fit, wrapping its controls there. From `lg` the three-column layout is unchanged.
- 1314217: `@bitakit/ui/components` adds the shadcn `ButtonGroup` (`ButtonGroup`, `ButtonGroupSeparator`,
  `ButtonGroupText`) in the theme's button radius, for joined controls such as a split button.
- dbc80fe: `@bitakit/ui/components` adds the shadcn `Empty` (`Empty`, `EmptyHeader`, `EmptyMedia`,
  `EmptyTitle`, `EmptyDescription`, `EmptyContent`), the shared version of the copies in Shell and
  App Preferences, for places with nothing to show: no results, nothing yet or an error. The theme
  already frames it. `PageHeader` takes an optional decorative `icon`, shown in a muted tile beside
  the title and subtitle.
- d63f96c: `@bitakit/ui/components` adds the shadcn `InputGroup` (`InputGroup`, `InputGroupAddon`,
  `InputGroupButton`, `InputGroupText`, `InputGroupInput`) with the theme's border and focus ring
  widths, for inputs with an icon, text or a small button inside their border, such as a search
  field with its icon.
- d985347: A `Button` used as a Radix trigger (`DropdownMenuTrigger asChild`, `PopoverTrigger asChild`, ...)
  keeps the theme's control finish: the trigger replaced its `data-slot`, so a split button's menu
  half and outline filter or menu triggers looked flat next to the other buttons. `theme.css` now
  also recognizes a Button by its `group/button` class.
- Updated dependencies [8187dde]
  - @bitakit/core@0.3.7

## 0.3.3

### Patch Changes

- 8305dfc: `@bitakit/ui/components` adds the shadcn `Carousel` (`CarouselContent`, `CarouselItem`, `CarouselPrevious`, `CarouselNext`, `useCarousel`, `CarouselApi`) in the radix-vega style, built on Embla, with Reicon chevrons.
- Updated dependencies [6cf4d4a]
  - @bitakit/core@0.3.6

## 0.3.2

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/core@0.3.5

## 0.3.1

### Patch Changes

- 28e697b: `useTranslation()` renders every text's fallback during hydration, as the server does, and
  translates right after. A route that hydrates after the runtime already translated (a Settings
  page loaded in German, for example) no longer reports a hydration mismatch.
- Updated dependencies [95f6c6e]
- Updated dependencies [a29bb47]
  - @bitakit/core@0.3.1

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/core@0.3.0

## 0.2.10

### Patch Changes

- 3917b35: Add the optional UI-free scheduler with task contributions, runtime schedule sources, Croner
  execution and awaited cleanup. Extend integration installers with their owner's execution
  context and export the shared contribution expander. Add exact-first, unambiguous
  case-insensitive identifier resolution without renaming existing declarations or stored keys.
  Service observers expose per-call correlation and duration through async settlement.
- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [3917b35]
- Updated dependencies [c84b956]
  - @bitakit/core@0.2.9

## 0.2.9

### Patch Changes

- ec6b3c6: Restore application label fallbacks, share canonical display-title precedence across plugin
  consumers, and align first-party descriptions with their published manifests. Preserve metadata
  diagnostics across catalog activation, avoid warnings about generated npm-name fallbacks, and
  report included-folder conflicts using their actual precedence.

  Accept npm dependency aliases in build catalogs while preserving canonical package provenance.
  Generate compatible imports for nested TypeScript source entries. Require Discovery 0.2.5 or
  later for Core testing and the optional package installer. Info reports static ID conflicts,
  runtime plugin IDs and unselected copies distinctly; missing versions remain explicitly unknown.
  Static ID conflicts have their own heading, separate from unavailable live state.

  Nested-copy resolution deliberately loads the code and CSS of the selected physical copy.
  Previously a bare root import could execute a different hoisted version from the one discovery
  had recorded. Inventory record keys identify a physical installation and can change with hoisting;
  package identity and runtime plugin IDs remain separate.

- Updated dependencies [ec6b3c6]
- Updated dependencies [afeb033]
  - @bitakit/core@0.2.8

## 0.2.8

### Patch Changes

- 9e26994: `PageHeader` wraps its trailing controls instead of squeezing the title: with many toolbar Actions the title keeps at least 12rem and the buttons flow onto the next line.
- 9e26994: Add `--selected` and `--selected-border` theme tokens for one selected state (the muted surface with a primary-tinted edge by default); `FieldLabel` choice cards use them, and select triggers get the same round corners as text inputs. Shell's theme defaults and bundled themes define both tokens.
- 9e26994: A `SidebarGroup` in the sidebar's header or footer no longer adds its own padding to theirs, so a section contributed to `sidebar.header` or `sidebar.footer` lines up with the groups in the sidebar's content.
- 9e26994: `StandardActionMenu` closes after a navigation item routes: the link cancels its click for client-side routing, so Radix never saw a selection and the menu stayed open over the new page.
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
  - @bitakit/core@0.2.7

## 0.2.7

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- Updated dependencies [4ccdd11]
  - @bitakit/core@0.2.6

## 0.2.6

### Patch Changes

- 03439c7: The plugin management Action (`runtime.plugins.change`) binds whenever the runtime is ready and
  idle. Before, an app whose plugins have no `onStart` hooks logged
  `[bitakit] Host Actions could not start` in React Strict Mode (every development page load) and
  left the Action unbound, because the runtime was stopped for Strict Mode's second mount when the
  binding ran and nothing retried it.
- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- 4e5ef15: `PluginSlot` takes `fallback`, rendered while no contribution is placed and instead of a failing
  occupant of a single slot, and passes `children` to its contributions so layouts can wrap pages.
  For single slots, `useSlot` keeps the candidate `selectSingle` picks, reports `ambiguous` or
  `choice-unavailable` with `diagnostics.candidates`, logs a tie once, and renders the selected file
  contribution before the runtime has started (after payload validation) so the default does not
  flash. Entries carry their contribution key as `entryKey`; `SlotProps` includes `children`.
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
  - @bitakit/core@0.2.5

## 0.2.5

### Patch Changes

- 982ac8c: Bundle Warm Sand, Soft Rose, Calm Sage, High Contrast and Slate Flat as optional themes in
  Appearance. Each includes light and dark palettes and reuses the central color, corner and
  depth tokens. Keep BitaKit Default selected initially and retain the existing personal-copy flow.

  Split Appearance into Themes and Layout settings pages, preserving the existing Themes URL
  and the shared settings values.

  Add Ocean Blue, Golden Amber and Forest Green with the default raised finish. Show selected
  themes and draft changes in a responsive live preview, add visual choice samples, and keep
  the color picker open when interacting with its portaled sliders.

  Use the shared RadioGroup primitives and standard settings choice cards for corner radius,
  surface shadow and button finish, matching the existing color scheme controls.

  Include interactive checkbox and radio samples in the live preview, backed by the standard
  shared primitives. Reset inherited effect tokens so raised previews also work while a flat
  theme is active.

  Slightly soften the standard checkbox corners through the shared radius token.

## 0.2.4

### Patch Changes

- 6c3b51f: Add side-effect-free plugin change previews and host-owned Action bindings through the existing
  runtime planner and ActionList. Enable session plugin controls with dependency confirmation,
  revision guards, protected owners and recovery feedback.

  Use shared standard Card and Item groups with wrapping plugin metadata, standard switches,
  separators and scrollbar clearance. Show all filtered plugins without pagination or full-row
  hover while preserving URL-backed search, tag filters and detail navigation.

- dfeee14: Use the central card surface for the App Bar and a uniform foreground outline for inset content, preserving theme and preset colors.
- e8a3314: Make the App Bar bottom divider more visible using the theme foreground color.

## 0.2.3

### Patch Changes

- 796c36f: Slot outlets follow only the Actions their own entries reference. A component or data slot no
  longer rebuilds its view, and re-renders every contribution, whenever any Action runs or a service
  change refreshes Action presentation; an Actions slot renders again only when one of its own
  Actions changes. `PluginSlot` memoizes each contribution on its component and payload.
