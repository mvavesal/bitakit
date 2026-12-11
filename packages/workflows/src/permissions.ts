import { definePermissions } from '@bitakit/core';

/** Who edits, publishes and runs an organization's workflows is the app's decision in `roles.ts`. */
export default definePermissions({ workflows: ['manage'] });
