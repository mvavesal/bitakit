import { integrationsWebhook } from '@bitakit/integrations/webhook';
import { server } from '@/bitakit.gen.server';

/** The requests of connected services: each connection has an address of its own. */
export const { POST } = integrationsWebhook(server);
