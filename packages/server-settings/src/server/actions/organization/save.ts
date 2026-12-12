import { defineAction } from '@bitakit/core/server';
import { saveInput } from '../../rules.js';

/** server-settings.organization.save: changes one setting of the active organization. */
export default defineAction({
  access: { permission: { organizationSettings: ['manage'] } },
  expose: true,
  input: saveInput,
  async execute({ input, ctx, services }) {
    await services['server-settings'].store.save(ctx, 'organization', input.key, input.value);
    return { value: input.value, writable: true };
  },
});
