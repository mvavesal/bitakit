import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { inbox } from '../../index.js';

/** Makes every plugin's `server/contributions/notification-topics/<name>.ts` known to the inbox. */
export default defineInstaller<'notification-topics'>((values, context) => {
  const notes = getService(context.services, inbox);
  const releases: (() => void)[] = [];
  try {
    for (const { id, definition } of values) releases.push(notes.register(id, definition));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
