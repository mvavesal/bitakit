import { definePermissions } from '@bitakit/core';

/** Who may change an organization's settings is the app's decision in `roles.ts`. */
export default definePermissions({ organizationSettings: ['manage'] });
