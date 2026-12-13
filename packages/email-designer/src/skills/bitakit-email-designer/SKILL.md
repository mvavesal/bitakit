---
name: bitakit-email-designer
description: 'Build and preview BitaKit email templates, blocks and translations in @bitakit/email-designer. Check delivery prerequisites when a designed email cannot be sent.'
---

# BitaKit email design

If the host has `canvas.session`, inspect the active document, locale, revision and selected block before using the native editor. Check the original target again before applying edits. The Canvas snapshot contains metadata only.

Read the installed `@bitakit/email-designer/AGENTS.md` for document operations, supported blocks and permissions. For SMTP transport alone, inspect the host's `@bitakit/email` provider and the Nodemailer listing.

- Use the existing list and designer routes or `EmailDesigner` from the React entry. Check data storage, property inspector and published `email-designer.*` operations before building a screen.
- Start from `standardTemplates` or the saved document. Keep stable block IDs. Use `applyEmailOps` for programmatic changes and the server render entry for MJML and HTML.
- Preview a draft with representative variables in each affected language. Check required fields, links and fallback text. Verify the selected published revision separately when diagnosing delivery.
- Keep preview, publishing and sending separate. Never send a test or real email without permission for its recipients and content.
