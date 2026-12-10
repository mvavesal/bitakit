import { definePermissions } from '@bitakit/core';

/** Who may remove an organization's files is the app's decision in `roles.ts`. */
export default definePermissions({ files: ['manage'] });
