/**
 * The contribution kind this package owns: a plugin that installs marketplace products of its own
 * format adds `server/contributions/marketplace-installers/<name>.ts` (defineMarketplaceInstaller).
 * Server only: installers run in the marketplace plugin's server operations.
 */
export default function discovery() {
  return [
    {
      name: 'marketplace.installers',
      directory: 'marketplace-installers',
      runtime: 'server',
      from: '@bitakit/marketplace',
      normalize: 'discoverInstallers',
    },
  ];
}
