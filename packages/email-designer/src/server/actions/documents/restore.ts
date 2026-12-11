import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { editEmails } from '../../../access.js';
import { answer, at, version } from '../-shared.js';

/** email-designer.documents.restore: an earlier version becomes the working copy again. */
export default defineAction({
  access: { permission: editEmails },
  expose: true,
  input: z.strictObject({ ...at, version, revision: z.number().int().min(1) }),
  execute: ({ input, ctx, services }) =>
    answer(() =>
      services['email-designer'].documents.restore(ctx, input.kind, input.id, input.locale, {
        expectedVersion: input.version,
        revision: input.revision,
      }),
    ),
});
