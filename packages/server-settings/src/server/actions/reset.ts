import { defineAction } from '@bitakit/core/server';
import { resetInput } from '../rules.js';

/** server-settings.reset: the signed-in person's setting goes back to its default. */
export default defineAction({
  access: 'user',
  expose: true,
  input: resetInput,
  async execute({ input, ctx, services }) {
    await services['server-settings'].store.reset(ctx, 'user', input.key);
    return { value: undefined, writable: true };
  },
});
