import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiCredits, manageAiCredits } from '../../index.js';

/** ai-credits.buy: the payment provider's page for a pack. The credits arrive once it is paid. */
export default defineAction({
  access: { permission: manageAiCredits },
  expose: true,
  input: z.strictObject({ pack: z.string().min(1).max(40) }),
  execute: ({ input, ctx, services }) => getService(services, aiCredits).buy(ctx, input),
});
