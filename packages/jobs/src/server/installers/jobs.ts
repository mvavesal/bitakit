import { getService } from '@bitakit/core';
import { defineInstaller } from '@bitakit/core/server';
import { jobs } from '../../index.js';

/** Makes every plugin's `server/contributions/jobs/<name>.ts` known to the queue. */
export default defineInstaller<'jobs'>((values, context) => {
  const queue = getService(context.services, jobs);
  if (!context.config || !context.events || !context.settings)
    throw new Error('Jobs need a runtime that gives each one its own plugin context.');
  const owner = {
    services: context.services,
    config: context.config,
    events: context.events,
    settings: context.settings,
  };
  const releases: (() => void)[] = [];
  try {
    for (const { id, definition } of values) releases.push(queue.register(id, definition, owner));
  } catch (error) {
    for (const release of releases) release();
    throw error;
  }
  return () => {
    for (const release of releases.reverse()) release();
  };
});
