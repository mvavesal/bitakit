# @bitakit/ai-credits

## 0.3.5

### Patch Changes

- 768b5bf: The guide and the marketplace page name `npx bitakit setup`; the setup steps are only what a person has to do.

## 0.3.4

### Patch Changes

- c4f3aa1: The AI credits notifications have their own group title and sentence on the Notifications page ("AI credits"), instead of the plugin id.
- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.
- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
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
- fc0605a: Who the people of an organization are is now one contract, `organizationPeople` in `@bitakit/core`
  (`members(organizationId, ids?)`), answered by the app's sign-in. `@bitakit/ai` and
  `@bitakit/ai-credits` ask it (`peopleNames`) and no longer read the sign-in's tables `member` and
  `user` by name; where the app's sign-in does not answer yet, the tables are still read for one more
  release. `memberNames` is deprecated.

## 0.3.1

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
