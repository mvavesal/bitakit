# @bitakit/email-designer

## 0.3.6

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.5

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.

## 0.3.4

### Patch Changes

- 1d090c7: Expose the active editor's identity, selection, revision and supported operations through Canvas. Connect the email editor when Canvas is installed and bundle guidance for visual editing and workflow integrations.
- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.

## 0.3.3

### Patch Changes

- 0096f9e: The starting emails and standard blocks say `{{organization.name}}` instead of the CMS word `{{workspace.name}}`, and the designer's labels no longer speak of a workspace ("Use the default header").
- 69f083d: The package ships its marketplace page (`marketplace/`): its listing with the setup it needs, the page text, a cover, an icon and screenshots of the real screens with made-up data. `homepage` points to its README.
- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 9fb3757: The package names the plugins it cannot work without in `bitakit.dependencies`: AI assistant and AI credits need AI, Billing needs Plans, Stripe billing needs Billing, Email designer needs Property inspector, Integrations and Webhooks need Background jobs, Workflows needs Integrations and Background jobs. An app's discovery now starts them in that order and says clearly when one is missing; the marketplace shows them as what the package needs.

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- 2443a26: `BackLink` in `@bitakit/ui/components`: the small "← All …" link above a page's title, a ghost
  button with the router's link (`as={Link}`). The email designer uses it instead of its own link.
  The Emails list is a plain table like the other lists, and an empty list shows its "New email"
  button once, in the header.
- 2d4a610: The email designer brings its screens: `/email-designer` (list, new email from a starting email)
  and `/email-designer/<id>` (canvas, properties, save, publish, preview, test send, archive), with
  the action `email-designer.open` and the client service `email-designer.emails`. Each screen is a
  replaceable part: one file `ui/slots/email-designer.list.tsx` or `email-designer.editor.tsx` in the
  app or a plugin replaces it. `@bitakit/email-designer/standard` exports the screens and the
  standard designer kit; `documents.create` and `documents.get` take the default language when none
  is given; `EmailDesigner` has `keepComponents`.

  `@bitakit/ui/designer` is new: the designer frame, toolbar, properties panel, selection frame,
  floating toolbar, insert button and `Sortable` (moved from KnightCMS), and `cardSurface` /
  `cardInteractive` in `@bitakit/ui/components`. `@bitakit/property-inspector/standard` is new: an
  inspector kit drawn with `@bitakit/ui` and `StandardInspectorProvider`.

- 3eac26b: New package `@bitakit/email-designer`: emails designed from blocks. The canvas, fourteen standard
  blocks and six starting emails (moved from KnightCMS; block ids unchanged), a store on its own two
  tables with versions, languages and publishing, the rendering to HTML (MJML) and the sending of a
  published email through the app's email provider. An app that keeps documents elsewhere fills
  `EmailDocumentStore` and uses the same rules (`@bitakit/email-designer/render`).
- 220eb39: `Table` gets `framed` for a list that stands on a page: the card frame, a muted header band,
  comfortable rows and padding inside the frame. Plain tables keep their outer columns in line with
  the text around them. The workflows, runs and emails lists use the framed look.
