import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { webhooks } from '../../index.js';

/** Makes every plugin's `server/contributions/webhook-events/<name>.ts` known to the webhooks. */
export default defineInstaller<'webhook-events'>((values, context) => {
  const service = getService(context.services, webhooks);
  const releases: (() => void)[] = [];
  try {
    for (const { id, definition } of values) releases.push(service.register(id, definition));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
