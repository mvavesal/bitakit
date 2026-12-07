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
 * A picture for the split sign-in frame: its address (an app path such as `/sign-in.jpg`, or a
 * full URL), or an object with the address, the text for people who cannot see it (`alt`; empty
 * by default, for a picture that only decorates) and a `title` and `text` that the frame shows
 * over the picture's lower edge.
 */
export type ShellAuthPicture =
  | string
  | { src: string; alt?: string; title?: string; text?: string };
/**
 * The frame of sign-in pages (the `layout.auth` family) while nothing replaces it: `centered`
 * (default), a narrow column with the brand above the page, or `split`, the page beside a panel.
 * `form` is the side the page takes in a split frame. The panel shows what fills the
 * `shell.auth.aside` slot, otherwise the picture of the page (`pictures`, keyed by the last
 * segment of the page's path: `sign-in`, `sign-up`, `forgot-password`, ...), otherwise `picture`.
 */
export type ShellAuthOptions = {
  layout?: 'centered' | 'split';
  form?: 'start' | 'end';
  picture?: ShellAuthPicture;
  pictures?: Readonly<Record<string, ShellAuthPicture>>;
};
export type ShellOptions = {
  /** Explicit Action slot rendered by the frame. Default `shell.navigation`. */
  navigationSlot?: string;
  /** Additional app themes, additive to the bundled Shell themes. */
  themes?: readonly ShellThemeInput[];
  /**
   * Themes plugins ship in `themes/<id>.json`, by plugin ID; discovery fills it. They are offered
   * beside the app's themes with the source `plugin` and the key `plugin:<pluginId>:<id>`.
   */
  pluginThemes?: Readonly<Record<string, readonly ShellThemeInput[]>>;
  /** Theme presets offered next to `default` in the Appearance settings. */
  presets?: readonly ShellPreset[];
  /** The frame an app starts with, and whether people may change it. */
  frame?: ShellFrameOptions;
  /** The frame of sign-in pages. */
  auth?: ShellAuthOptions;
};

const authPicture = z.union([
  z.string().min(1),
  z.strictObject({
    src: z.string().min(1),
    alt: z.string().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
  }),
]);

/**
 * The Shell options, for example as the schema of `configs/shell.ts`. Unknown keys are
 * rejected, so options that no longer exist fail with their name.
 */
export const shellOptions: z.ZodType<ShellOptions, ShellOptions> = z.strictObject({
  themes: z.array(themeSchema).readonly().optional(),
  pluginThemes: z.record(z.string().min(1), z.array(themeSchema).readonly()).readonly().optional(),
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
      picture: authPicture.optional(),
      pictures: z
        .record(
          z.string().regex(/^[a-z0-9-]+$/, 'Use the last segment of a page path.'),
          authPicture,
        )
        .readonly()
        .optional(),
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
      `Unknown Shell option ${keys}.${path ? '' : ' Supported options: auth, frame, navigationSlot, pluginThemes, presets, themes.'}`,
    );
  }
  throw new Error(
    path
      ? `Invalid Shell option "${path}": ${issue.message}`
      : `Invalid Shell options: ${issue.message}`,
  );
}
