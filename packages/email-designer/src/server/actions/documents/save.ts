import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { editEmails } from '../../../access.js';
import { answer, at, data, version } from '../-shared.js';

/** email-designer.documents.save: changes the working copy; `version` is the one that was read. */
export default defineAction({
  access: { permission: editEmails },
  expose: true,
  input: z.strictObject({ ...at, version, data }),
  execute: ({ input, ctx, services }) =>
    answer(() =>
      services['email-designer'].documents.save(ctx, input.kind, input.id, input.locale, {
        expectedVersion: input.version,
        data: input.data,
      }),
    ),
});
