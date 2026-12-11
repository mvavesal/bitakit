import { getService } from '@bitakit/core';
import { defineAction, OperationError } from '@bitakit/core/server';
import { z } from 'zod';
import { integrationLimits, integrations, integrationsCaller } from '../../index.js';

/**
 * integrations.receive: one request a connected service sent. Private: only `integrationsWebhook`
 * runs it, as the system caller `integrations.receive`; for anyone else it does not exist.
 */
export default defineAction({
  access: 'user',
  input: z.strictObject({
    owner: z.string().min(1).max(200).optional(),
    hook: z.string().min(1).max(100),
    body: z.string().max(integrationLimits.maxBytes),
    headers: z.record(z.string().max(200), z.string().max(8000)),
  }),
  execute: ({ input, ctx, services }) => {
    const user = ctx.user as { id?: string; system?: boolean } | null;
    if (user?.system !== true || user.id !== `system:${integrationsCaller}`)
      throw new OperationError('NOT_FOUND', 'Operation not found.');
    return getService(services, integrations).receive(input);
  },
});
