---
'@bitakit/cli': patch
---

`bitakit publish` hands an app in to the marketplace as a **Starter**, a complete app people create with
`npm create @bitakit/app@latest <folder> -- --starter <id>`. In an app's folder, `--starter` (or a yes in a
terminal) packs the files Git tracks into one archive and hands it in with the `marketplace/` folder as its
page; `marketplace/listing.json` then remembers the kind and the item id. The archive never holds
environment files (only `.env.example`, whose comments are the questions a new app's creator is asked),
`node_modules`, `.git`, build output, symbolic links or the `marketplace/` folder, and `--dry-run` lists
every file and what was left out. The JSON result gains `type: "starter"` and `archive`.

New command `bitakit marketplace open`: opens this folder's item on your desk on the marketplace's website
(its page editor and versions), or the desk itself; `--no-browser` and `--json` only answer the address.

The package now exports what reads a starter (`readStarter`, `unpackStarter`, `starterText`,
`createCatalogReader`) for `@bitakit/create-app`, and depends on `tar`.
