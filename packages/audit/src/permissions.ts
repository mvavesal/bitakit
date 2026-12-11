import { definePermissions } from '@bitakit/core';

/** Who may read an organization's log is the app's decision in `roles.ts`. */
export default definePermissions({ audit: ['read'] });
