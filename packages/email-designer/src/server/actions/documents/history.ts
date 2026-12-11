import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { readEmails } from '../../../access.js';
import { answer, at } from '../-shared.js';

/** email-designer.documents.history: a document's versions, newest first. */
export default defineAction({
  access: { permission: readEmails },
  expose: true,
  input: z.strictObject(at),
  execute: ({ input, ctx, services }) =>
    answer(() =>
      services['email-designer'].documents.history(ctx, input.kind, input.id, input.locale),
    ),
});
