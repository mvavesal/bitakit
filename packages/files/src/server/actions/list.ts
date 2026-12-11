import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { fileLimits } from '../../index.js';

/** files.list: the files of the member's organization, newest first. */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.strictObject({
    page: z.number().int().min(1).max(100_000).default(1),
    pageSize: z.number().int().min(1).max(fileLimits.pageSize).default(25),
  }),
  execute: ({ input, ctx, services }) => services.files.store.list(ctx, input),
});
