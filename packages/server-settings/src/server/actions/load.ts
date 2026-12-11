import { defineAction } from '@bitakit/core/server';
import { loadInput, type StoredSettingView } from '../rules.js';

/** server-settings.load: the signed-in person's own stored values of `keys`. */
export default defineAction({
  access: 'user',
  expose: true,
  input: loadInput,
  async execute({ input, ctx, services }): Promise<Record<string, StoredSettingView>> {
    const stored = await services['server-settings'].store.load(ctx, 'user', input.keys);
    return Object.fromEntries(
      input.keys.map((key) => [key, { value: stored[key], writable: true }]),
    );
  },
});
