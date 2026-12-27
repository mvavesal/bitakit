# @bitakit/ai-assistant

## 0.3.5

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.4

### Patch Changes

- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.
- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.

## 0.3.3

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.2

### Patch Changes

- 39cd180: `@bitakit/assistant` is now `@bitakit/ai-assistant`, beside `@bitakit/ai` and `@bitakit/ai-credits`. Renamed with it:
  the plugin id (`ai-assistant`), its operations and services (`ai-assistant.chats`, `ai-assistant.tools`, …), its text
  keys (`aiAssistant.*`), the default route (`/api/ai-assistant`) and the default name of the panel ("AI assistant").
  The table `AssistantChat` and the exported names (`assistantHandler`, `useAssistant`, …) stay. AI, AI credits and
  the inbox offer their tools to the renamed service.
- ab55ed5: The history service keeps a chat for an app that answers in a route of its own: `save(ctx, key, messages, { title })`
  is public beside `list`, `get`, `rename` and `remove`. The package asks for the same AI SDK versions as `@bitakit/ai`
  (`ai ^7.0.166`, `@ai-sdk/react ^4.0.170`), so an app that has them keeps one copy.

## 0.3.1

### Patch Changes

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

- cef1c4c: Looks come from the shared parts only. `PromptBox` is an `InputGroup` with the new
  `InputGroupTextarea`, so its corners, border, focus ring and sizes are the theme's field look. An
  `Item` rendered as a button reacts on hover like one rendered as a link. `ReplyText` draws tables
  with `Table` and inline code without a size of its own; `CodeBlock`'s Copy is a plain ghost button.
  The assistant's welcome, starter questions, messages, steps, approval card and history are `Empty`,
  `Item`, `StatusChip` and `Card`. The AI and AI credits pages drop their own frames and heights.

  `@bitakit/shell`: what the app puts into the sidebar's header and footer (the brand, the account
  menu) is never wider than the sidebar, so a long organization name or email ends in "…" instead of
  running out of the frame.
