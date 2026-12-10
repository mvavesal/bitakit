import { defineRoles } from '@bitakit/core';

/**
 * This app's organization roles and what each may do. `organizationSettings` is declared by the
 * installed package `@bitakit/server-settings`: the app decides here who may change an
 * organization's settings. Add your own plugins' permissions to the roles that hold them.
 */
export default defineRoles({
  owner: { standard: 'owner', grants: { organizationSettings: ['manage'] } },
  admin: { standard: 'admin', grants: { organizationSettings: ['manage'] } },
  member: { standard: 'member' },
});
