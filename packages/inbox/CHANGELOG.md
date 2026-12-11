# @bitakit/inbox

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

- 16c6d22: New package `@bitakit/inbox`: notifications inside an app. Each person's notes in an
  organization live in the plugin's own table; plugins bring topics as files
  (`server/contributions/notification-topics/<name>.ts`, `defineNotificationTopic`) that fire
  after a server operation or on an event; each person chooses per topic where they hear about it
  (the setting `inbox.topics`, kept by `@bitakit/server-settings`); the email copy goes out as a
  system email of `@bitakit/email`. Operations: `inbox.list`, `inbox.unread`, `inbox.read`,
  `inbox.topics`. No screen yet.

  `@bitakit/email`: the system emails service tells the app's own address (`address`), so a sender
  can make a path of the app a full link.
