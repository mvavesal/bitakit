import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { emailService } from '@bitakit/email';
import { z } from 'zod';
import { sendEmails } from '../../access.js';
import { standardBlocks } from '../../blocks/index.js';
import { filledEmail, renderEmail, renderInput } from '../../render.js';
import { EmailError } from '../../store.js';
import { answer } from './-shared.js';

/**
 * email-designer.send: sends a published template, filled with values, to up to ten addresses –
 * one email each, through the app's email provider.
 */
export default defineAction({
  access: { permission: sendEmails },
  expose: true,
  input: z.strictObject({
    ...renderInput.shape,
    to: z.array(z.email().max(254)).min(1).max(10),
  }),
  execute: ({ input: { to, ...input }, ctx, services }) =>
    answer(async () => {
      const { entry, subject, html } = await filledEmail(
        services['email-designer'].documents,
        ctx,
        input,
        (document, values) => renderEmail(document, values, standardBlocks),
      );
      const messages: string[] = [];
      try {
        const provider = getService(services, emailService);
        for (const address of to)
          messages.push((await provider.send({ to: address, subject, html })).messageId);
      } catch (error) {
        throw new EmailError(
          'MAIL_FAILED',
          error instanceof Error ? error.message : 'The email could not be sent.',
        );
      }
      return { template: entry.documentId, locale: entry.locale, subject, messages };
    }),
});
