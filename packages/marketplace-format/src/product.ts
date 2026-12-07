import { z } from 'zod';
import { httpsUrl, productId, relativePath } from './ids.js';
import { kindSchema } from './kind.js';

/**
 * One of the product's own plugins, named so that item pages can show what an item needs: `id` is
 * the id listings use in `needs.plugins`, `docs` where people read about it.
 */
export const productPluginSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().min(1).optional(),
  docs: httpsUrl.optional(),
});
export type ProductPlugin = z.output<typeof productPluginSchema>;

/**
 * A product's profile (`bitakit.product@1`), kept in the product's repository and submitted to the
 * marketplace. Its id is the app's `bitakit.bundle`. It declares the kinds the product owns; their
 * approval and the categories stay with the marketplace. `plugins` names its own plugins for the
 * requirements on item pages; a plugin it does not list shows by its id.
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
    plugins: z.array(productPluginSchema).default([]),
  })
  .superRefine((product, context) => {
    product.kinds.forEach((kind, index) => {
      if (kind.id.slice(0, kind.id.lastIndexOf('.')) !== product.id)
        context.addIssue({
          code: 'custom',
          path: ['kinds', index, 'id'],
          message: `A product declares only its own kinds: "${product.id}.<name>".`,
        });
      // A starter is created by BitaKit's generator from BitaKit's own format; an app made for a
      // product is a "bitakit.starter" that names the product.
      if (kind.installWay === 'create')
        context.addIssue({
          code: 'custom',
          path: ['kinds', index, 'installWay'],
          message:
            'A product declares "in-app" and "build" kinds. A starter is always a "bitakit.starter"; one made for this product names it as its product.',
        });
    });
    product.plugins.forEach((plugin, index) => {
      if (product.plugins.findIndex((entry) => entry.id === plugin.id) !== index)
        context.addIssue({
          code: 'custom',
          path: ['plugins', index, 'id'],
          message: `Plugin "${plugin.id}" is declared twice.`,
        });
    });
  });
export type Product = z.output<typeof productSchema>;
