import { definePermissions } from '@bitakit/core';

/** Who may read, change, publish and send an organization's emails is the app's decision in `roles.ts`. */
export default definePermissions({ emails: ['read', 'edit', 'publish', 'send'] });
