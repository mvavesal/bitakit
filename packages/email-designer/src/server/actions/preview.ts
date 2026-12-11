import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { readEmails } from '../../access.js';
import { standardBlocks } from '../../blocks/index.js';
import { parseEmailDocument } from '../../index.js';
import { renderEmail } from '../../render.js';
import { EmailError } from '../../store.js';
import { answer } from './-shared.js';

/** email-designer.preview: a designed email as HTML, saved or not, with its placeholders left empty. */
export default defineAction({
  access: { permission: readEmails },
  expose: true,
  input: z.strictObject({
    payload: z.string().min(2).max(512_000),
    values: z.record(z.string(), z.json()).default({}),
  }),
  execute: ({ input }) =>
    answer(async () => {
      let html: string;
      try {
        html = await renderEmail(parseEmailDocument(input.payload), input.values, standardBlocks);
      } catch (error) {
        throw new EmailError(
          'VALIDATION',
          error instanceof Error ? error.message : 'The email could not be rendered.',
        );
      }
      return { html };
    }),
});
