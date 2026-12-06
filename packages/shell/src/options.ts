import { z } from 'zod';
import { themeSchema, type ShellThemeInput } from './themes.js';
import type { ShellFrame } from './appearance.js';

/** A theme preset: CSS a host or package ships under `[data-theme-preset="<id>"]`. */
export type ShellPreset = { id: string; label?: string };
/**
 * The app's own frame: the default of each Layout setting (`ShellFrame`), for people who have not
 * chosen yet. `userChoice: false` keeps the frame as configured: Settings → Layout then offers none
 * of these settings, and a value a person stored earlier is not used.
 */
export type ShellFrameOptions = Partial<ShellFrame> & { userChoice?: boolean };
/**
 * The frame of sign-in pages (the `layout.auth` family) while nothing replaces it: `centered`
 * (default), a narrow column with the brand above the page, or `split`, the page beside a panel
 * that shows the `shell.auth.aside` slot. `form` is the side the page takes in a split frame.
 */
export type ShellAuthOptions = { layout?: 'centered' | 'split'; form?: 'start' | 'end' };
export type ShellOptions = {
  /** Explicit Action slot rendered by the frame. Default `shell.navigation`. */
  navigationSlot?: string;
  /** Additional app themes, additive to the bundled Shell themes. */
  themes?: readonly ShellThemeInput[];
  /** Theme presets offered next to `default` in the Appearance settings. */
  presets?: readonly ShellPreset[];
  /** The frame an app starts with, and whether people may change it. */
  frame?: ShellFrameOptions;
  /** The frame of sign-in pages. */
  auth?: ShellAuthOptions;
};

/**
 * The Shell options, for example as the schema of `configs/shell.ts`. Unknown keys are
 * rejected, so options that no longer exist fail with their name.
 */
export const shellOptions: z.ZodType<ShellOptions, ShellOptions> = z.strictObject({
  themes: z.array(themeSchema).readonly().optional(),
  navigationSlot: z.string().optional(),
  presets: z
    .array(z.strictObject({ id: z.string(), label: z.string().optional() }))
    .readonly()
    .optional(),
  frame: z
    .strictObject({
      navigation: z.enum(['sidebar', 'navbar']).optional(),
      sidebar: z.enum(['inset', 'floating', 'classic']).optional(),
      sidebarSide: z.enum(['left', 'right']).optional(),
      sidebarCollapse: z.enum(['hidden', 'icons']).optional(),
      navbar: z.enum(['inline', 'stacked', 'centered']).optional(),
      userChoice: z.boolean().optional(),
    })
    .optional(),
  auth: z
    .strictObject({
      layout: z.enum(['centered', 'split']).optional(),
      form: z.enum(['start', 'end']).optional(),
    })
    .optional(),
});

/** Validates the factory input and names the first invalid key. */
export function parseShellOptions(options: unknown): ShellOptions {
  const result = shellOptions.safeParse(options ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const path = issue.path.map(String).join('.');
  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.map((key) => `"${path ? `${path}.` : ''}${key}"`).join(', ');
    throw new Error(
      `Unknown Shell option ${keys}.${path ? '' : ' Supported options: auth, frame, navigationSlot, presets, themes.'}`,
    );
  }
  throw new Error(
    path
      ? `Invalid Shell option "${path}": ${issue.message}`
      : `Invalid Shell options: ${issue.message}`,
  );
}
