import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { files } from '../../index.js';

/** Makes every plugin's `server/contributions/storage-providers/<name>.ts` known to the store. */
export default defineInstaller<'storage-providers'>((values, context) => {
  const store = getService(context.services, files);
  const releases: (() => void)[] = [];
  try {
    for (const { id, definition } of values) releases.push(store.register(id, definition));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
