# @bitakit/ai

## 0.3.2

### Patch Changes

- a091183: The AI usage names its places: `ai.models.addPlaces({ label, list })` (like `ai-credits`'s), so the report's `places` carry a `name` and the report a `placeLabel`, and the page shows "Workspaces" with their names instead of bare IDs.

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
