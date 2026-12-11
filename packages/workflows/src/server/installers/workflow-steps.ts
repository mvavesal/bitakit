import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { workflows } from '../../index.js';

/** Offers every plugin's `server/contributions/workflow-steps/<name>.ts` to the workflows. */
export default defineInstaller<'workflow-steps'>((values, context) => {
  const engine = getService(context.services, workflows);
  const releases: (() => void)[] = [];
  try {
    for (const { id, plugin, definition } of values)
      releases.push(engine.addStep(id, definition, plugin));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
