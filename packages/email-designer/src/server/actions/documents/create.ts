import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { editEmails } from '../../../access.js';
import { answer, at, data, kind } from '../-shared.js';

/** email-designer.documents.create: a new document, or with `documentId` a further language of one. */
export default defineAction({
  access: { permission: editEmails },
  expose: true,
  input: z.strictObject({ kind, locale: at.locale, data, documentId: at.id.optional() }),
  execute: ({ input: { kind, ...input }, ctx, services }) =>
    answer(() => services['email-designer'].documents.create(ctx, kind, input)),
});
