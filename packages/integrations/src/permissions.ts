import { definePermissions } from '@bitakit/core';

/** Who connects, pauses and disconnects an organization's integrations is the app's decision in `roles.ts`. */
export default definePermissions({ integrations: ['manage'] });
