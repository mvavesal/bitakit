import { z } from 'zod';
import { providesSchema, type ProvidesRecord } from './provides.js';

/**
 * The replaceable parts of an app that a package can fill, as the ids a `bitakit.plugin` listing
 * counts in `contains`. Each id is the part's slot name: the frames (`layout.<family>`) and screens
 * that `@bitakit/shell` declares, and the sign-in screens of `@bitakit/better-auth-ui`. A package
 * that fills one is a shell or a sign-in style without saying so: a marketplace suggests its
 * categories from these ids.
 */
export const pluginParts = Object.freeze([
  { id: 'layout.app', label: 'App frames' },
  { id: 'layout.auth', label: 'Sign-in frames' },
  { id: 'layout.error', label: 'Error frames' },
  { id: 'layout.full-page', label: 'Full-page frames' },
  { id: 'screen.sign-in', label: 'Sign-in screens' },
  { id: 'screen.sign-up', label: 'Sign-up screens' },
  { id: 'screen.forgot-password', label: 'Forgot-password screens' },
  { id: 'screen.reset-password', label: 'Reset-password screens' },
  { id: 'screen.reset-link-sent', label: 'Reset-link-sent screens' },
  { id: 'screen.verify-email', label: 'Verify-email screens' },
  { id: 'screen.two-factor', label: 'Two-factor screens' },
  { id: 'screen.not-found', label: 'Not-found screens' },
  { id: 'screen.error', label: 'Error screens' },
  { id: 'screen.forbidden', label: 'Forbidden screens' },
  { id: 'screen.loading', label: 'Loading screens' },
] as const);

/**
 * Everything a `bitakit.plugin` listing counts in `contains`: the replaceable parts
 * (`pluginParts`), then `themes`, the themes a package ships (`themes/<id>.json`) for
 * Settings → Themes, and `skills`, the agent skills it ships (`skills/<name>/SKILL.md`) for coding
 * agents. Neither is a part: nothing chooses them in an app; people pick a theme, and
 * `bitakit init --update-agent-files` copies the skills.
 */
export const pluginContents = Object.freeze([
  ...pluginParts,
  { id: 'themes', label: 'Themes' },
  { id: 'skills', label: 'Agent skills' },
] as const);

/** The part that frames every normal page of an app: what `bitakit shell use` chooses by default. */
const framePart = 'layout.app';
const partOrder: ReadonlyMap<string, number> = new Map(
  pluginParts.map((part, index) => [part.id, index]),
);

/** Whether a contains id is a replaceable part of an app (`pluginParts`), which an app chooses. */
export const isPluginPart = (id: string): boolean => partOrder.has(id);

/** What a listing counts in `contains`: one entry per id. */
export type ListingContains = { id: string; count: number }[];

/**
 * The record `bitakit build` writes as `dist/plugin.slots.json` (version 1), as far as a
 * marketplace reads it: `contributions`, the components a package puts into slots. A layout file
 * is a candidate for `layout.<family>` with its variant as `key`. Older builds wrote no list.
 */
export const slotManifestSchema = z.object({
  version: z.literal(1),
  contributions: z
    .array(z.object({ slot: z.string().min(1), key: z.string().optional(), file: z.string() }))
    .optional(),
});
export type SlotManifest = z.output<typeof slotManifestSchema>;

/**
 * A listing's `contains` from a package's build records: from `dist/plugin.slots.json`, for each
 * replaceable part (`pluginParts`) the number of candidates the package ships for it, in the
 * parts' order; from `dist/plugin.provides.json` (`provides`, optional), the numbers of themes and
 * agent skills it ships as `themes` and `skills`, last. What it puts into other slots is not counted. A slot record without
 * the list (an older build) says the package fills nothing; a package without a provides record
 * (an older build) counts neither. An error when a file is not such a record. Never written by
 * hand: the marketplace reads both from the package.
 */
export function packageContains(
  manifest: unknown,
  provides?: unknown,
):
  | {
      contains: ListingContains;
      skills?: ProvidesRecord['skills'];
      extensions?: ProvidesRecord['extensions'];
    }
  | { error: string } {
  const parsed = slotManifestSchema.safeParse(manifest);
  if (!parsed.success) return { error: 'dist/plugin.slots.json is not a slot record.' };
  const offered = provides === undefined ? undefined : providesSchema.safeParse(provides);
  if (offered && !offered.success)
    return { error: 'dist/plugin.provides.json is not a provides record.' };
  const counts = new Map<string, number>();
  for (const { slot } of parsed.data.contributions ?? [])
    if (partOrder.has(slot)) counts.set(slot, (counts.get(slot) ?? 0) + 1);
  const themes = offered?.data.themes.length ?? 0;
  const skills = offered?.data.skills.length ?? 0;
  return {
    ...(offered?.data.extensions?.length ? { extensions: offered.data.extensions } : {}),
    ...(offered?.data.skills.length ? { skills: offered.data.skills } : {}),
    contains: [
      ...[...counts]
        .sort(([a], [b]) => partOrder.get(a)! - partOrder.get(b)!)
        .map(([id, count]) => ({ id, count })),
      ...(themes ? [{ id: 'themes', count: themes }] : []),
      ...(skills ? [{ id: 'skills', count: skills }] : []),
    ],
  };
}

/** Whether two listings count the same contents, whatever their order. */
export function sameContains(a: ListingContains, b: ListingContains) {
  const text = (list: ListingContains) =>
    JSON.stringify([...list].map(({ id, count }) => [id, count]).sort());
  return text(a) === text(b);
}

/**
 * The command that chooses a package's parts in an app (`bitakit shell use`, from `@bitakit/cli`),
 * or undefined when the item is no package or fills no replaceable part. A package that fills only
 * the app's frame is chosen there; any other is chosen in every part it fills (`--all`). The
 * command takes the package's name, so the listing needs to carry no plugin id.
 */
export function chooseCommand(item: {
  readonly artifact: { readonly type: string; readonly name?: string };
  readonly contains: readonly { readonly id: string }[];
}): string | undefined {
  const parts = item.contains.filter((entry) => partOrder.has(entry.id));
  if (item.artifact.type !== 'npm' || !item.artifact.name || !parts.length) return undefined;
  const frameOnly = parts.every((entry) => entry.id === framePart);
  return `npx bitakit shell use ${item.artifact.name}${frameOnly ? '' : ' --all'}`;
}
