/**
 * Audit events are server files: a plugin puts each one in
 * `server/contributions/audit-events/<name>.ts` (`defineAuditEvent`). Its action is
 * `<plugin>.<file>`.
 */
export default function discovery() {
  return [
    {
      name: 'audit-events',
      directory: 'audit-events',
      runtime: 'server',
      from: '@bitakit/audit',
      normalize: 'discoverAuditEvents',
    },
  ];
}
