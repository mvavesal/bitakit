import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/**
 * marketplace.publisher: a publisher's public profile (name, logo, trust, bio, website and how many
 * items it has), for its page. NOT_FOUND for a publisher the marketplace does not know.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.object({ id: z.string().min(1).max(100) }),
  async execute({ input, services, signal }) {
    return (await services.marketplace.catalog.publisher(input.id, signal)).publisher;
  },
});
