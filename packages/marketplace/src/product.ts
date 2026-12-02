import { z } from 'zod';
import { productId, relativePath } from './ids.js';
import { kindSchema } from './kind.js';

/**
 * A product's profile (`bitakit.product@1`), kept in the product's repository and submitted to the
 * marketplace. Its id is the app's `bitakit.bundle`. It declares the kinds the product owns; their
 * approval and the categories stay with the marketplace.
 */
export const productSchema = z
  .strictObject({
    format: z.literal('bitakit.product@1'),
    id: productId,
    name: z.string().min(1),
    summary: z.string().min(1),
    homepage: z.url().optional(),
    logo: relativePath.optional(),
    kinds: z.array(kindSchema).default([]),
  })
  .superRefine((product, context) => {
    product.kinds.forEach((kind, index) => {
      if (kind.id.slice(0, kind.id.lastIndexOf('.')) !== product.id)
        context.addIssue({
          code: 'custom',
          path: ['kinds', index, 'id'],
          message: `A product declares only its own kinds: "${product.id}.<name>".`,
        });
    });
  });
export type Product = z.output<typeof productSchema>;
