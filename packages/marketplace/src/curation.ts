import { z } from 'zod';
import { categoryId, containsId, kindId } from './ids.js';
import { kindStatus } from './kind.js';

/** One category of the super admin's list, shared by all products. Archived ones stay resolvable. */
export const categorySchema = z.strictObject({
  id: categoryId,
  label: z.string().min(1),
  archived: z.boolean().default(false),
});
export type Category = z.output<typeof categorySchema>;

/** The marketplace's own record of an item, editable without a new version. */
export const itemRecordSchema = z.strictObject({
  categories: z.array(categoryId).default([]),
  featured: z.boolean().default(false),
  hidden: z.boolean().default(false),
});
export type ItemRecord = z.output<typeof itemRecordSchema>;

/** The super admin's map from what an item contains to the category it suggests. */
export const suggestionsSchema = z.record(containsId, categoryId);
export type Suggestions = z.output<typeof suggestionsSchema>;

/** The super admin's decisions on the kinds products declared. */
export const kindDecisionsSchema = z.record(kindId, kindStatus.exclude(['proposed']));
export type KindDecisions = z.output<typeof kindDecisionsSchema>;

/** Categories the super admin's map suggests for an item, from what its listing contains. */
export function suggestCategories(
  contains: readonly { id: string }[],
  suggestions: Suggestions,
): string[] {
  return [
    ...new Set(contains.map((entry) => suggestions[entry.id]).filter((id) => id !== undefined)),
  ];
}
