import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { publishEmails } from '../../../access.js';
import { answer, at, version } from '../-shared.js';

/** email-designer.documents.publish: the working copy becomes what is sent; `published: false` takes it back. */
export default defineAction({
  access: { permission: publishEmails },
  expose: true,
  input: z.strictObject({ ...at, version, published: z.boolean().default(true) }),
  execute: ({ input, ctx, services }) =>
    answer(() => {
      const documents = services['email-designer'].documents;
      return (input.published ? documents.publish : documents.unpublish)(
        ctx,
        input.kind,
        input.id,
        input.locale,
        input.version,
      );
    }),
});
