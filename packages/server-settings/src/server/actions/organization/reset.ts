import { defineAction } from '@bitakit/core/server';
import { manageOrganization, resetInput } from '../../rules.js';

/** server-settings.organization.reset: a setting of the active organization goes back to its default. */
export default defineAction({
  access: { permission: manageOrganization },
  expose: true,
  input: resetInput,
  async execute({ input, ctx, services }) {
    await services['server-settings'].store.reset(ctx, 'organization', input.key);
    return { value: undefined, writable: true };
  },
});
