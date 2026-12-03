import { z } from 'zod';
import { categoryId, containsId, kindId, publisherId } from './ids.js';
import { kindStatus } from './kind.js';

/** One category of the super admin's list, shared by all apps. Archived ones stay resolvable. */
export const categorySchema = z.strictObject({
  id: categoryId,
  label: z.string().min(1),
  archived: z.boolean().default(false),
});
export type Category = z.output<typeof categorySchema>;

/** The marketplace's own record of a product, editable without a new version. */
export const productRecordSchema = z.strictObject({
  categories: z.array(categoryId).default([]),
  featured: z.boolean().default(false),
  hidden: z.boolean().default(false),
});
export type ProductRecord = z.output<typeof productRecordSchema>;

/** The super admin's map from what a product contains to the category it suggests. */
export const suggestionsSchema = z.record(containsId, categoryId);
export type Suggestions = z.output<typeof suggestionsSchema>;

/** The super admin's decisions on the kinds apps declared. */
export const kindDecisionsSchema = z.record(kindId, kindStatus.exclude(['proposed']));
export type KindDecisions = z.output<typeof kindDecisionsSchema>;

/** How far the marketplace vouches for a publisher: `official`, or `community` (the default). */
export const trustLevel = z.enum(['official', 'community']);
export type Trust = z.output<typeof trustLevel>;

/**
 * The marketplace's trust in publishers, by publisher id (the product id's prefix). A publisher it does
 * not list is community. The marketplace decides it (D16); listings never carry it.
 */
export const publisherTrustSchema = z.record(publisherId, trustLevel);
export type PublisherTrust = z.output<typeof publisherTrustSchema>;

/** Categories the super admin's map suggests for a product, from what its listing contains. */
export function suggestCategories(
  contains: readonly { id: string }[],
  suggestions: Suggestions,
): string[] {
  return [
    ...new Set(contains.map((entry) => suggestions[entry.id]).filter((id) => id !== undefined)),
  ];
}
