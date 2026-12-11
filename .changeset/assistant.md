---
'@bitakit/assistant': patch
'@bitakit/ui': patch
'@bitakit/core': patch
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
'@bitakit/inbox': patch
---

`@bitakit/assistant` is new: a chat beside every page (button in `app-bar.end`, a docked panel, a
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
