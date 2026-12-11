/**
 * Things an organization buys once are server files: a plugin puts each in
 * `server/contributions/billing-items/<name>.ts` (`defineBillingItem`). Its id is
 * `<plugin>.<name>`; purchases keep it, so it never changes.
 */
export default function discovery() {
  return [
    {
      name: 'billing-items',
      directory: 'billing-items',
      runtime: 'server',
      from: '@bitakit/billing',
      normalize: 'discoverBillingItems',
    },
  ];
}
