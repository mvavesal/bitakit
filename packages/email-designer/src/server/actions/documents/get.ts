import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { readEmails } from '../../../access.js';
import { answer, at } from '../-shared.js';

/** email-designer.documents.get: one document in one language (the working copy). */
export default defineAction({
  access: { permission: readEmails },
  expose: true,
  input: z.strictObject({ ...at, locale: at.locale.optional() }),
  // Without a language: the plugin's default one (`defaultLocale`); the answer says which it is.
  execute: ({ input, ctx, services }) =>
    answer(() => {
      const documents = services['email-designer'].documents;
      return documents.get(ctx, input.kind, input.id, input.locale ?? documents.defaultLocale());
    }),
});
