import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { audit } from '../../index.js';

/** Makes every plugin's `server/contributions/audit-events/<name>.ts` known to the log. */
export default defineInstaller<'audit-events'>((values, context) => {
  const log = getService(context.services, audit);
  const releases: (() => void)[] = [];
  try {
    for (const { id, definition } of values) releases.push(log.register(id, definition));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
