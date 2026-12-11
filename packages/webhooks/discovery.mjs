/**
 * Webhook events are server files: a plugin puts each event it offers to the outside in
 * `server/contributions/webhook-events/<name>.ts` (`defineWebhookEvent`). Its name is
 * `<plugin>.<file>`.
 */
export default function discovery() {
  return [
    {
      name: 'webhook-events',
      directory: 'webhook-events',
      runtime: 'server',
      from: '@bitakit/webhooks',
      normalize: 'discoverWebhookEvents',
    },
  ];
}
