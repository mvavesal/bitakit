/**
 * Storage providers are server files: a plugin puts each place files can be kept in
 * `server/contributions/storage-providers/<name>.ts` (`defineStorageProvider`). Its name is
 * `<plugin>.<file>` (`files.local`).
 */
export default function discovery() {
  return [
    {
      name: 'storage-providers',
      directory: 'storage-providers',
      runtime: 'server',
      from: '@bitakit/files',
      normalize: 'discoverStorageProviders',
    },
  ];
}
