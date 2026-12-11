import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { aiModels } from '../../index.js';

/** ai.connection: the app's provider and models, for the organization's AI section. No key. */
export default defineAction({
  access: 'organization',
  expose: true,
  execute: ({ ctx, services }) => getService(services, aiModels).view(ctx),
});
