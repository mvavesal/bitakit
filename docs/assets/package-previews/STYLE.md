# BitaKit package card style

Use this guide when adding a published BitaKit package. The approved visual references are [Scheduler](scheduler.jpg) and [Organizations](organizations.jpg). Scheduler shows the layout for a short title. Organizations shows how to fit a longer name. Keep these two cards as reference images for future generations.

## Composition

- Work on a **1280 × 640** landscape canvas. Give the left side to the words and the right side to one illustration. Use generous outer margins, with about 6% padding on the left. Keep the two halves visually separate.
- On the left, use three levels of type. Set **BitaKit** in small, bold navy type, the package name in a much larger bold Swiss-style sans serif, and one short sentence in regular navy underneath. Align all three to the same edge. Preserve product casing such as `oRPC` and `next-intl`.
- Pick one recognizable object that shows what the package does. Use the rounded silhouettes and slight irregularity of cut paper. A clock folded into a calendar expresses scheduling, and three overlapping member cards express organizations. Keep details large enough to read as a thumbnail.
- Use warm ivory paper (`#FAF7EF`), deep navy (`#122F4D`) and ochre gold (`#EBB759`). Keep texture subtle and shapes broad. Leave out extra labels, borders, badges, photographic effects and invented logos.

## Generate a new card

Choose a display name, a one-line description that matches the package README, and an illustration subject. Supply the approved Scheduler card as the layout and style reference to the image generator. For a long name, also compare the result with Organizations.

> Create a 2:1 BitaKit package card in the same style and layout as the reference. Keep the ivory background, navy typography, gold and navy cut-paper illustration, three levels of type and generous margins. On the left set “BitaKit”, then “[package title]”, then “[one short sentence]”. On the right draw [one concrete motif] in bold, simple overlapping shapes. Use only those three text elements. Match the reference’s visual scale and keep the text and illustration apart.

For the repository cover use **BitaKit** as the title and omit the small repeated wordmark. GitHub has one social preview for the entire repository. Package-specific previews belong in the individual package READMEs.

## Export and publish

1. Check the wordmark, title, casing, punctuation, and illustration at full size and at a 320-pixel preview width. Preserve readable spacing and uncropped artwork.
2. Export `<package-slug>.webp` for the web and `<package-slug>.jpg` for GitHub at **1280 × 640**. The approved exports used Sharp with WebP quality 86, smart subsampling and effort 6. The JPG used MozJPEG at quality 82 with 4:4:4 chroma sampling to preserve the type edges. Aim for under 100 kB for WebP and 180 kB for JPG. Compare visually before reducing quality.
3. Save both files beside this guide and add the preview to the [gallery](README.md). Use the public raw WebP URL in the package README, with an alt description that includes the package purpose. This also works for public npm packages maintained in the private integrations repository.
4. Verify that the raw URLs return the corresponding image without signing in. Include a patch changeset when the shipped package README changes. The package page on npm updates through its normal release.
