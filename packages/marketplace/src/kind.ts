import { z } from 'zod';
import { containsId, formatId, kindId } from './ids.js';

/**
 * What a kind of product is and how it installs. An app declares its own kinds in its profile; the
 * marketplace's super admin approves them. A product's kind follows from its artifact (an npm package
 * for build kinds, a file format for in-app kinds) and is never chosen by hand.
 */
export const kindSchema = z.strictObject({
  id: kindId,
  label: z.string().min(1),
  /** `in-app`: data the app installs itself, also on a shared cloud. `build`: code, needs a build. */
  installWay: z.enum(['in-app', 'build']),
  /** File formats of this kind; one format belongs to exactly one kind. */
  formats: z.array(formatId).default([]),
  /** What a product of this kind can contain; listings count these, filters and the detail page show them. */
  contains: z.array(z.strictObject({ id: containsId, label: z.string().min(1) })).default([]),
});
export type Kind = z.output<typeof kindSchema>;

/** The super admin's decision on a kind. A kind without a decision is proposed; only approved kinds are listed. */
export const kindStatus = z.enum(['proposed', 'approved', 'rejected']);
export type KindStatus = z.output<typeof kindStatus>;

/** The kinds BitaKit itself owns. They are always available and need no approval. */
export const bitakitKinds: readonly Kind[] = Object.freeze([
  kindSchema.parse({ id: 'bitakit.plugin', label: 'Plugin', installWay: 'build' }),
]);
