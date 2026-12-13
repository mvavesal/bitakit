import { defineAction } from '@bitakit/core/server';
import { filledEmail, renderEmail, renderInput } from '../../render.js';
import { answer } from './-shared.js';

/** email-designer.render: a published template filled with values – its subject and HTML, nothing sent. */
export default defineAction({
  access: { permission: { emails: ['read'] } },
  expose: true,
  input: renderInput,
  execute: ({ input, ctx, services }) =>
    answer(async () => {
      const { entry, subject, html } = await filledEmail(
        services['email-designer'].documents,
        ctx,
        input,
        (document, values) =>
          renderEmail(document, values, services['email-designer'].catalog.blocks),
      );
      return { template: entry.documentId, locale: entry.locale, subject, html };
    }),
});
