import { defineConfig } from '@bitakit/core';
import { defaultMarketplaceUrl } from '../api.js';

// Which marketplace this app reads. Hosts override it in bitakit.config.ts:
// `configOverrides: { marketplace: { catalog: { url: 'http://localhost:3230' } } }`.
export default defineConfig({ defaults: { url: defaultMarketplaceUrl } });
