import { defineInstaller, type ServerServices } from '@bitakit/core/server';

// This plugin owns the kind `marketplace.installers` (see discovery.mjs): every plugin's
// `server/contributions/marketplace-installers/<name>.ts` lands in the installers service.
export default defineInstaller<'marketplace.installers'>((values, { services }) =>
  (services as unknown as ServerServices).marketplace.installers.register(values),
);
