import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { editEmails } from '../../../access.js';
import { answer, at, data, kind } from '../-shared.js';

/** email-designer.documents.create: a new document, or with `documentId` a further language of one. */
export default defineAction({
  access: { permission: editEmails },
  expose: true,
  input: z.strictObject({
    kind,
    locale: at.locale.optional(),
    data,
    documentId: at.id.optional(),
  }),
  // Without a language the document gets the plugin's default one (`defaultLocale`).
  execute: ({ input: { kind, locale, ...input }, ctx, services }) =>
    answer(() => {
      const documents = services['email-designer'].documents;
      return documents.create(ctx, kind, { ...input, locale: locale ?? documents.defaultLocale() });
    }),
});
