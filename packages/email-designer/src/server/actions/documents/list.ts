import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { readEmails } from '../../../access.js';
import { answer, kind } from '../-shared.js';

/** email-designer.documents.list: one page of emails, shared pieces or looks in one language. */
export default defineAction({
  access: { permission: readEmails },
  expose: true,
  input: z.strictObject({
    kind,
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    locale: z.string().min(2).max(35).optional(),
    q: z.string().max(200).optional(),
    sort: z.enum(['title', '-title', 'updatedAt', '-updatedAt']).optional(),
  }),
  execute: ({ input: { kind, ...query }, ctx, services }) =>
    answer(() => services['email-designer'].documents.list(ctx, kind, query)),
});
