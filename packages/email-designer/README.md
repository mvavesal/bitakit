# @bitakit/email-designer

Design emails from blocks: the canvas, fourteen standard blocks and six starting emails, a store
with versions, languages and publishing, the rendering to HTML and the sending.

`npx bitakit setup @bitakit/email-designer` publishes its operations (`email-designer.*` in
`bitakit.config.ts`), grants `emails` to owner and admin and adds a link to the Shell's navigation
(`src/actions/emails.ts`).

Installed, the app has the pages `/email-designer` (the list) and `/email-designer/<id>` (the
designer). Each is a replaceable part: a file `src/ui/slots/email-designer.list.tsx` or
`src/ui/slots/email-designer.editor.tsx` draws your own instead.

```ts
// a published email, filled and sent: POST /api/rpc/email-designer.send
{ template: '<id>', locale: 'en', values: { name: 'Ada' }, to: ['ada@example.com'] }
```

See [AGENTS.md](./AGENTS.md) for the parts, the operations and the storage contract.

## Extension authoring

Use `npx bitakit add email-template brand/welcome`, `npx bitakit add email-style brand/ocean`
or `npx bitakit add email-block brand/rule`. Omit `brand/` in a plugin package.
`defineEmailStyle` uses the existing brand parser. Style IDs follow the same naming
rule as templates. New drafts apply the selected style once and keep their own snapshot.
The template style remains the default. Blocks run in both the editor and server renderer.
Keep them safe on both sides and export the consuming package's server half. Templates
and styles are client contributions. Test the packed plugin and preview its custom block.
