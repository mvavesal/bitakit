import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { aiCredits, readAiCredits } from '../../index.js';

/** ai-credits.overview: the balance, what was used today, this month and per day, and the credits added. */
export default defineAction({
  access: { permission: readAiCredits },
  expose: true,
  execute: ({ ctx, services }) => getService(services, aiCredits).overview(ctx),
});
