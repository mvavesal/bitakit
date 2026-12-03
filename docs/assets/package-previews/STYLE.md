# BitaKit package card style

Use this guide when adding a published BitaKit package. The approved visual references are [Scheduler](scheduler.jpg) and [Organizations](organizations.jpg). Scheduler shows the layout for a short title. Organizations shows how to fit a longer name. Keep these two cards as reference images for future generations.

## Composition

- Work on a **1280 × 640** landscape canvas. Give the left side to the words and the right side to one illustration. Use generous outer margins, with about 6% padding on the left. Keep the two halves visually separate.
- Place the two-color [BitaKit wordmark](../../../apps/docs/public/brand/bitakit-logo.svg) above the package name, in the upper-left position shown on [Next.js](next.jpg). Use the light-theme SVG at its native proportions. Trim its transparent margins to `viewBox="6 30 273 71"`, then place the visible artwork at **x 80, y 134, width 174 px**. Core keeps its existing title treatment, and the repository cover has its own layout below. Set the package name in a large bold Swiss-style sans serif and the one-line description beneath it in regular navy. Preserve product casing such as `oRPC` and `next-intl`.
- Pick one recognizable object that shows what the package does. Use the rounded silhouettes and slight irregularity of cut paper. A clock folded into a calendar expresses scheduling. Two simple people express team membership on the Organizations card. Keep details large enough to read as a thumbnail.
- Center the illustration near **x 960, y 320**. For a typical feature, fit its visible outline inside **305 × 277 px** and preserve its aspect ratio. Compare its apparent weight at thumbnail size with [MCP](mcp.jpg) or [Next.js](next.jpg). A wide, shallow mark such as [Nodemailer](nodemailer.jpg) can extend farther horizontally. The [Organizations team symbol](organizations.jpg) is only 248 px wide.
- Use warm ivory paper (`#FAF7EF`), deep navy (`#122F4D`) and ochre gold (`#EBB759`). Keep texture subtle and shapes broad. Leave out extra labels, borders, badges, photographic effects and invented logos.

## Choosing the illustration

For a framework or protocol adapter, take the recognizable silhouette from the upstream project and render it directly on ivory. Use navy for the main shape and ochre for one meaningful part, such as a fold, stroke, or wave. Keep openings and proportions from the source. Let the mark fill the right side on its own, centered near **x 960, y 320**. The [Next.js](next.jpg) circle is part of its symbol. [Strapi](strapi.jpg) uses just the folded monogram, and [Nodemailer](nodemailer.jpg) uses its origami mark.

Use the [reusable two-color symbols](symbols/) when available. Start and Query share a single TanStack symbol. Their package names and descriptions identify the two integrations. Credit each adapted symbol in the [artwork credits](../../../THIRD_PARTY_NOTICES.md#package-preview-artwork).

For a feature, illustrate the relationship a user needs to understand. Core shows smaller plugin nodes attached to a central hub. The two overlapping language tiles on next-intl use **A** and **文** to convey translation.

## Generate a new card

Choose the package display name and one short description from its README. Keep the approved Scheduler card as the layout reference for feature illustrations. Organizations provides the reference for a long title. Leave clear space above the title for the real BitaKit wordmark, then place the SVG during export. For adapters, place the two-color symbol in the same step.

> Create a 2:1 BitaKit package card with an ivory background, navy typography, and generous margins. On the left set “[package title]” and “[one short sentence]”. Leave the upper-left area clear for the BitaKit logo. For a feature, draw one concrete motif in navy and gold on the right, with broad paper shapes and very little texture. For an adapter, leave the right side clear for its symbol. Match the reference’s visual scale and preserve the gap between text and artwork.

For the repository cover, use the [two-color BitaKit wordmark](../../../apps/docs/public/brand/bitakit-logo.svg) as the title. Render the trimmed artwork 520 px wide, align its left edge with the tagline, and pair it with the castle from the [original BitaKit banner](../readme/bitakit-banner.png). Keep the tall central tower, two side towers and arched gate readable as one silhouette. Omit the small repeated wordmark. GitHub has one social preview for the entire repository. Package-specific previews belong in the individual package READMEs.

## Export and publish

1. Check the wordmark, title, casing, punctuation, and illustration at full size and at a 320-pixel preview width. Preserve readable spacing and uncropped artwork.
2. Export `<package-slug>.webp` for the web and `<package-slug>.jpg` for GitHub at **1280 × 640**. The approved exports used Sharp with WebP quality 86, smart subsampling and effort 6. The JPG used MozJPEG at quality 82 with 4:4:4 chroma sampling to preserve the type edges. Aim for under 100 kB for WebP and 180 kB for JPG. Compare visually before reducing quality.
3. Save both files beside this guide and add the preview to the [gallery](README.md). Use the public raw WebP URL in the package README, with an alt description that includes the package purpose. This also works for public npm packages maintained in the private integrations repository.
4. Verify that the raw URLs return the corresponding image without signing in. Include a patch changeset when the shipped package README changes. The package page on npm updates through its normal release.
