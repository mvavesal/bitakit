import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { aiCredits, readAiCredits } from '../../index.js';

/** ai-credits.limits: the monthly limits with this month's use per person and place. */
export default defineAction({
  access: { permission: readAiCredits },
  expose: true,
  execute: ({ ctx, services }) => getService(services, aiCredits).limitsOverview(ctx),
});
