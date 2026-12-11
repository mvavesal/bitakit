---
'@bitakit/ui': patch
'@bitakit/assistant': patch
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
'@bitakit/shell': patch
---

Looks come from the shared parts only. `PromptBox` is an `InputGroup` with the new
`InputGroupTextarea`, so its corners, border, focus ring and sizes are the theme's field look. An
`Item` rendered as a button reacts on hover like one rendered as a link. `ReplyText` draws tables
with `Table` and inline code without a size of its own; `CodeBlock`'s Copy is a plain ghost button.
The assistant's welcome, starter questions, messages, steps, approval card and history are `Empty`,
`Item`, `StatusChip` and `Card`. The AI and AI credits pages drop their own frames and heights.

`@bitakit/shell`: what the app puts into the sidebar's header and footer (the brand, the account
menu) is never wider than the sidebar, so a long organization name or email ends in "…" instead of
running out of the frame.
