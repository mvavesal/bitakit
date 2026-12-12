---
'@bitakit/ai-assistant': patch
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
'@bitakit/inbox': patch
---

`@bitakit/assistant` is now `@bitakit/ai-assistant`, beside `@bitakit/ai` and `@bitakit/ai-credits`. Renamed with it:
the plugin id (`ai-assistant`), its operations and services (`ai-assistant.chats`, `ai-assistant.tools`, …), its text
keys (`aiAssistant.*`), the default route (`/api/ai-assistant`) and the default name of the panel ("AI assistant").
The table `AssistantChat` and the exported names (`assistantHandler`, `useAssistant`, …) stay. AI, AI credits and
the inbox offer their tools to the renamed service.
