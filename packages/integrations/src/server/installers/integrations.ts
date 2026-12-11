import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { integrations } from '../../index.js';

/** Offers every plugin's `server/contributions/integrations/<name>.ts` to the organizations. */
export default defineInstaller<'integrations'>((values, context) => {
  const connections = getService(context.services, integrations);
  const releases: (() => void)[] = [];
  try {
    for (const { id, plugin, definition } of values)
      releases.push(connections.add(id, definition, plugin));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
