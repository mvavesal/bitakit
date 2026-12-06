---
'@bitakit/mcp': patch
---

A refusal reaches the agent as `CODE: message` also when the app's bundler loaded Core twice
(for example in a Next.js route), and lists the invalid input fields; before, such a refusal
read "The operation failed."
