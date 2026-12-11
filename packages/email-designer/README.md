# @bitakit/email-designer

Design emails from blocks: the canvas, fourteen standard blocks and six starting emails, a store
with versions, languages and publishing, the rendering to HTML and the sending.

```ts
// bitakit.config.ts
server: { publish: ['email-designer.*'] },
```

Installed, the app has the pages `/email-designer` (the list) and `/email-designer/<id>` (the
designer). Each is a replaceable part: a file `src/ui/slots/email-designer.list.tsx` or
`src/ui/slots/email-designer.editor.tsx` draws your own instead.

```ts
// a published email, filled and sent: POST /api/rpc/email-designer.send
{ template: '<id>', locale: 'en', values: { name: 'Ada' }, to: ['ada@example.com'] }
```

See [AGENTS.md](./AGENTS.md) for the parts, the operations and the storage contract.
