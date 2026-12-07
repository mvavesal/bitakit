import { z } from 'zod';
import { containsId, formatId, kindId } from './ids.js';
import { installWayIds } from './install-ways.js';
import { pluginContents } from './listing-contains.js';

/**
 * What a kind of item is and how it installs. A product declares its own kinds in its profile; the
 * marketplace's super admin approves them. An item's kind follows from its artifact (an npm package
 * for build kinds, a file format for in-app and create kinds) and is never chosen by hand.
 */
export const kindSchema = z.strictObject({
  id: kindId,
  label: z.string().min(1),
  /**
   * The item type (`installWays`): `in-app` (Instant) is data the product installs itself, also on
   * a shared cloud; `build` (Package) is code that needs a build; `create` (Starter) is a whole
   * app a developer creates from an archive.
   */
  installWay: z.enum(installWayIds),
  /** File formats of this kind; one format belongs to exactly one kind. */
  formats: z.array(formatId).default([]),
  /** What an item of this kind can contain; listings count these, filters and the detail page show them. */
  contains: z.array(z.strictObject({ id: containsId, label: z.string().min(1) })).default([]),
});
export type Kind = z.output<typeof kindSchema>;

/** The super admin's decision on a kind. A kind without a decision is proposed; only approved kinds are listed. */
export const kindStatus = z.enum(['proposed', 'approved', 'rejected']);
export type KindStatus = z.output<typeof kindStatus>;

/**
 * The format of a starter: one gzipped tar archive of an app's files, their paths relative to the
 * project root. `bitakit publish` packs it and `create-app --starter` unpacks it.
 */
export const starterFormat = 'bitakit.starter@1';

/**
 * The kinds BitaKit itself owns. They are always available and need no approval. A plugin counts
 * the replaceable parts of an app it fills (`pluginParts`: frames and screens), the themes and
 * the agent skills it ships (`pluginContents`).
 */
export const bitakitKinds: readonly Kind[] = Object.freeze([
  kindSchema.parse({
    id: 'bitakit.plugin',
    label: 'Plugin',
    installWay: 'build',
    contains: pluginContents,
  }),
  kindSchema.parse({
    id: 'bitakit.starter',
    label: 'Starter',
    installWay: 'create',
    formats: [starterFormat],
  }),
]);
