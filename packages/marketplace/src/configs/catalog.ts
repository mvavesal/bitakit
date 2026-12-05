import { defineConfig } from '@bitakit/core';
import { defaultMarketplaceUrl } from '../api.js';

// Which marketplace this app reads, and whether it lists packages. Hosts override it in
// bitakit.config.ts: `configOverrides: { marketplace: { catalog: { url: 'http://localhost:3230' } } }`.
// `packages: false` leaves packages (code that needs a build) out of the lists, for an app whose
// people cannot build it, such as a shared cloud; they still open by their address.
// `updates: false` turns off the update count, the one list request at start and the badge of
// `marketplace.open`.
export default defineConfig({
  defaults: { url: defaultMarketplaceUrl, packages: true, updates: true },
});
