import { defineService, requestContext } from '@bitakit/core/server';
import { appAuth } from '../auth';
import { createRequestContext } from '../request-context';

/**
 * The identity of every server operation call: the verified Better Auth session and membership
 * (see ../request-context.ts).
 */
export default defineService(
  () => ({
    async resolve(request: Request) {
      return createRequestContext(await appAuth()).resolve(request);
    },
  }),
  { provides: requestContext },
);
