import { definePermissions } from '@bitakit/core';

/** Who may read an organization's usage is the app's decision in `roles.ts`. */
export default definePermissions({ usage: ['read'] });
