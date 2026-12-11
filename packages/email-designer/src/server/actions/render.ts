import { defineAction } from '@bitakit/core/server';
import { readEmails } from '../../access.js';
import { standardBlocks } from '../../blocks/index.js';
import { filledEmail, renderEmail, renderInput } from '../../render.js';
import { answer } from './-shared.js';

/** email-designer.render: a published template filled with values – its subject and HTML, nothing sent. */
export default defineAction({
  access: { permission: readEmails },
  expose: true,
  input: renderInput,
  execute: ({ input, ctx, services }) =>
    answer(async () => {
      const { entry, subject, html } = await filledEmail(
        services['email-designer'].documents,
        ctx,
        input,
        (document, values) => renderEmail(document, values, standardBlocks),
      );
      return { template: entry.documentId, locale: entry.locale, subject, html };
    }),
});
