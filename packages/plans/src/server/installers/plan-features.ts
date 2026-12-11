import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { plans } from '../../index.js';

/** Makes every plugin's `server/contributions/plan-features/<id>.ts` known to the plans. */
export default defineInstaller<'plan-features'>((values, context) => {
  const service = getService(context.services, plans);
  const releases: (() => void)[] = [];
  try {
    for (const { id, plugin, definition } of values)
      releases.push(service.register({ ...definition, id }, plugin));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
