import { defineAction, OperationError } from '@bitakit/core/server';
import { z } from 'zod';

/**
 * marketplace.uninstall: removes an item this organization has, through the installer that reports
 * it as installed. It needs no marketplace answer, so it works also for an item the marketplace no
 * longer lists. The installer checks the person's own permission.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.object({ id: z.string().min(3).max(200) }),
  async execute({ input, ctx, services, application }) {
    const context = { ctx, services, application };
    const found = await services.marketplace.installers.installedItem(input.id, context);
    if (!found)
      throw new OperationError('NOT_FOUND', 'This organization has no such item to uninstall.');
    const result = (await found.installer.uninstall!(found.item, context)) ?? {};
    return { href: result.href ?? null, message: result.message ?? null };
  },
});
