import { defineAction } from '@bitakit/core/server';
import { loadInput, manageOrganization, type StoredSettingView } from '../../rules.js';

/**
 * server-settings.organization.load: the active organization's stored values of `keys`. Every
 * member reads them; `writable` says whether this person may change them.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  input: loadInput,
  async execute({ input, ctx, services }): Promise<Record<string, StoredSettingView>> {
    const [stored, writable] = await Promise.all([
      services['server-settings'].store.load(ctx, 'organization', input.keys),
      ctx.can(manageOrganization),
    ]);
    return Object.fromEntries(input.keys.map((key) => [key, { value: stored[key], writable }]));
  },
});
