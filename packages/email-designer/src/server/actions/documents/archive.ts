import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { editEmails } from '../../../access.js';
import { answer, at, version } from '../-shared.js';

/** email-designer.documents.archive: takes one language of a document out of the lists; its rows stay. */
export default defineAction({
  access: { permission: editEmails },
  expose: true,
  input: z.strictObject({ ...at, version }),
  execute: ({ input, ctx, services }) =>
    answer(() =>
      services['email-designer'].documents.archive(
        ctx,
        input.kind,
        input.id,
        input.locale,
        input.version,
      ),
    ),
});
