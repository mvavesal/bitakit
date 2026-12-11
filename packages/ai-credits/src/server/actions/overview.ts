import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { aiCredits, readAiCredits } from '../../index.js';

/** ai-credits.overview: the balance, what was used today, this month and per day, and the credits added. */
export default defineAction({
  title: "The organization's AI credits",
  description:
    "The organization's AI credits: the balance and its level, what was used today, this month and per day, and the credits added.",
  access: { permission: readAiCredits },
  expose: true,
  type: 'query',
  execute: ({ ctx, services }) => getService(services, aiCredits).overview(ctx),
});
