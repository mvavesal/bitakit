import { defineAction, OperationError } from '@bitakit/core/server';
import { z } from 'zod';

/**
 * marketplace.install: installs one product version through the installer of its kind. The listing
 * and the file come from the marketplace (the file checked against its sha256), never from the
 * caller. The installer checks the person's own permission.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.object({ id: z.string().min(3).max(200), version: z.string().min(1).max(100) }),
  async execute({ input, ctx, services, application, signal }) {
    const { listing, ...product } = await services.marketplace.catalog.product(
      input.id,
      input.version,
      signal,
    );
    const context = { ctx, services, application };
    const installer = services.marketplace.installers.of(listing.kind);
    const state = await services.marketplace.installers.state(product, listing, context);
    if (!installer || state.state === 'unavailable')
      throw new OperationError(
        'CONFLICT',
        state.state === 'unavailable' ? state.reason : 'This app cannot install it.',
      );
    if (state.state === 'installed')
      throw new OperationError(
        'CONFLICT',
        `${product.title} ${product.version} is installed already.`,
      );
    if (state.state === 'needs')
      throw new OperationError('CONFLICT', `First: ${state.reasons.join('; ')}.`);
    const file =
      listing.artifact.type === 'file'
        ? await services.marketplace.catalog.artifact(listing, signal)
        : undefined;
    const result = (await installer.install({ listing, file }, context)) ?? {};
    return {
      href: result.href ?? null,
      message: result.message ?? `${product.title} ${product.version} is installed.`,
    };
  },
});
