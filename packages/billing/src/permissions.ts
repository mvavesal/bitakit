import { definePermissions } from '@bitakit/core';

/** Who may see an organization's plan and billing, and who may pay or change it: the app decides in `roles.ts`. */
export default definePermissions({ billing: ['read', 'manage'] });
