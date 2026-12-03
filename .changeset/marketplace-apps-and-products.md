---
'@bitakit/marketplace': patch
---

Marketplace: apps and products. What gets extended is now an **app** (it was a "product") and what
a publisher offers is a **product** (it was an "item"), in the format, the `/v1` API, the client,
the shared UI and the in-app plugin. Breaking for the early-alpha marketplace:

- Format: the app profile is `bitakit.app@1` (`appSchema`, `App`, `appId`, `appRef`); a listing
  names its app in `app` instead of `product`; `productId` is now `<publisher>/<slug>`;
  `itemRecordSchema` is `productRecordSchema`. `checkCatalog` takes and returns `apps` and
  `products`.
- API: `/v1/apps`, `/v1/products` (filter `app`, scope `app`) and
  `/v1/products/<publisher>/<slug>`; the client's methods are `apps()`, `products()` and
  `product()`.
- UI: `ProductBrowser`, `ProductGrid`, `ProductCard`, `ProductDetail`, `ProductIcon`,
  `ProductCover` and `AppCard`.
- Plugin: the operations are `marketplace.products` and `marketplace.product`; an installer's
  `installed()` returns `InstalledProduct` entries.
