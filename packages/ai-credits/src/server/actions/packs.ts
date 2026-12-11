import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { aiCredits } from '../../index.js';

/** ai-credits.packs: the packs on sale, and whether buying is set up in this app. */
export default defineAction({
  access: 'organization',
  expose: true,
  execute: ({ services }) => getService(services, aiCredits).packs(),
});
