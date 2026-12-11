import { definePermissions } from '@bitakit/core';

/** Who may see what the organization's model calls used: the app decides in `roles.ts`. */
export default definePermissions({ ai: ['read'] });
