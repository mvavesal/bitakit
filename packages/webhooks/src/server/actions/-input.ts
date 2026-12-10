import { z } from 'zod';
import { webhookLimits } from '../../index.js';

export const id = z.string().min(1).max(64);
export const webhookInput = z.strictObject({
  name: z.string().min(1).max(webhookLimits.name),
  url: z.string().min(1).max(2048),
  events: z.array(z.string().min(1).max(191)).min(1).max(webhookLimits.events),
  status: z.enum(['active', 'paused']).default('active'),
});
