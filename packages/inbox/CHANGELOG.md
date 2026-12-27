# @bitakit/inbox

## 0.3.6

### Patch Changes

- 768b5bf: The guide and the marketplace page name `npx bitakit setup`; the setup steps are only what a person has to do.

## 0.3.5

### Patch Changes

- 0207b83: Two notification topics of the same event no longer write each note twice: an event runs each topic once. Before, every topic's listener ran all topics of that event, so N topics wrote N copies.
- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.

## 0.3.4

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.3

### Patch Changes

- 39cd180: `@bitakit/assistant` is now `@bitakit/ai-assistant`, beside `@bitakit/ai` and `@bitakit/ai-credits`. Renamed with it:
  the plugin id (`ai-assistant`), its operations and services (`ai-assistant.chats`, `ai-assistant.tools`, …), its text
  keys (`aiAssistant.*`), the default route (`/api/ai-assistant`) and the default name of the panel ("AI assistant").
  The table `AssistantChat` and the exported names (`assistantHandler`, `useAssistant`, …) stay. AI, AI credits and
  the inbox offer their tools to the renamed service.

## 0.3.2

### Patch Changes

- 81850ed: The inbox gets its screens and places: the bell in the app bar, Settings › Organization ›
  Notifications, and `PlaceNotifications` (`@bitakit/inbox/react`) for a place's own page. Apps with
  places (KnightCMS's workspaces) name them with `addPlaces`; a `level: 'place'` topic reaches only
  people who may open the place, is chosen per place (`inbox.places`) and shows only while the reader
  may still open it. Topics may carry their group's title, sentence, page and order, and an icon.
  `onNotified` hears who got new notes; `emails(send)` lets an app send the notification email its own
  way; `checkInbox()` makes the bell look again at once (a realtime push). Texts in `locales/en.json`
  and `locales/de.json` (`inbox.*`). The table `Notification` gains the column `place`.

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
