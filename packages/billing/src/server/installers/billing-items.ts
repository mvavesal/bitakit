import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { billingStore } from '../../index.js';

/** Makes every plugin's `server/contributions/billing-items/<name>.ts` buyable. */
export default defineInstaller<'billing-items'>((values, context) => {
  const store = getService(context.services, billingStore);
  const releases: (() => void)[] = [];
  try {
    for (const { id, plugin, definition } of values)
      releases.push(store.addItem(id, definition, plugin));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
