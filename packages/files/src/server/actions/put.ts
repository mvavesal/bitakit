import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/**
 * files.put: keeps a file for the member's organization. Not exposed: bytes do not travel as
 * JSON. The upload route (`filesHandler`) calls it in the server with the request's identity.
 */
export default defineAction({
  access: 'organization',
  input: z.object({ name: z.string().max(1000), bytes: z.instanceof(Uint8Array) }),
  execute: ({ input, ctx, services }) => services.files.store.put(ctx, input),
});
