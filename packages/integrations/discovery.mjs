/**
 * Integrations are server files: a plugin puts each in
 * `server/contributions/integrations/<name>.ts` (`defineIntegration`). Its id is the file name:
 * connections, incoming webhook addresses and workflow steps keep it, so it never changes.
 */
export default function discovery() {
  return [
    {
      name: 'integrations',
      directory: 'integrations',
      runtime: 'server',
      from: '@bitakit/integrations',
      normalize: 'discoverIntegrations',
    },
  ];
}
