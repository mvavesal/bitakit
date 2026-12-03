import { z } from 'zod';
import { appId, relativePath } from './ids.js';
import { kindSchema } from './kind.js';

/**
 * An app's profile (`bitakit.app@1`), kept in the app's repository and submitted to the
 * marketplace. Its id is the app's `bitakit.bundle`. It declares the kinds the app owns; their
 * approval and the categories stay with the marketplace.
 */
export const appSchema = z
  .strictObject({
    format: z.literal('bitakit.app@1'),
    id: appId,
    name: z.string().min(1),
    summary: z.string().min(1),
    homepage: z.url().optional(),
    logo: relativePath.optional(),
    kinds: z.array(kindSchema).default([]),
  })
  .superRefine((app, context) => {
    app.kinds.forEach((kind, index) => {
      if (kind.id.slice(0, kind.id.lastIndexOf('.')) !== app.id)
        context.addIssue({
          code: 'custom',
          path: ['kinds', index, 'id'],
          message: `An app declares only its own kinds: "${app.id}.<name>".`,
        });
    });
  });
export type App = z.output<typeof appSchema>;
