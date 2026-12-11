import { definePermissions } from '@bitakit/core';

/** Who may manage an organization's webhooks is the app's decision in `roles.ts`. */
export default definePermissions({ webhooks: ['manage'] });
