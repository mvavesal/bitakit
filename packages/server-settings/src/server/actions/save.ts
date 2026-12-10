import { defineAction } from '@bitakit/core/server';
import { saveInput } from '../rules.js';

/** server-settings.save: the signed-in person changes one of their own settings. */
export default defineAction({
  access: 'user',
  expose: true,
  input: saveInput,
  async execute({ input, ctx, services }) {
    await services['server-settings'].store.save(ctx, 'user', input.key, input.value);
    return { value: input.value, writable: true };
  },
});
