import { billingWebhook } from '@bitakit/billing/webhook';
import { server } from '@/bitakit.gen.server';

/** The payment provider's signed notifications: a plan changes only through them. */
export const { POST } = billingWebhook(server);
