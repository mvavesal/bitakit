import { z } from 'zod';
import {
  pictureFileName,
  pictureLimits,
  pictureSizes,
  sceneNamePattern,
  shotIds,
  shotOf,
  standardShots,
  type ItemSort,
  type PictureSize,
  type ShotId,
} from './standard.js';

// The scene list of an item (`marketplace/shots.json`): the pages to photograph and what to do
// on each before the picture. `bitakit marketplace shots` reads it and writes the pictures at the
// standard sizes. Strict on purpose: a misspelled field is an error, not a silently ignored wish.

const words = z.string().min(1);

/** How a step names its target, the way Playwright's locators do: one of these, never several. */
const targetFields = {
  /** An ARIA role, such as `button` or `link`; `name` is its accessible name. */
  role: words.optional(),
  name: words.optional(),
  /** Visible text. */
  text: words.optional(),
  /** A form field's label. */
  label: words.optional(),
  /** A `data-testid` value. */
  testId: words.optional(),
  /** Match the name or text exactly (case and whole string); a substring otherwise. */
  exact: z.boolean().optional(),
};
type TargetInput = { role?: string; name?: string; text?: string; label?: string; testId?: string };

function oneTarget(value: TargetInput, context: z.RefinementCtx) {
  const given = (['role', 'text', 'label', 'testId'] as const).filter(
    (key) => value[key] !== undefined,
  );
  if (given.length !== 1)
    context.addIssue({
      code: 'custom',
      message: 'Name the target with exactly one of "role", "text", "label" or "testId".',
    });
  if (value.name !== undefined && value.role === undefined)
    context.addIssue({ code: 'custom', path: ['name'], message: '"name" belongs to a "role".' });
}

export const shotTargetSchema = z.strictObject(targetFields).superRefine(oneTarget);
export type ShotTarget = z.output<typeof shotTargetSchema>;

/**
 * One step before a picture, by its word: `click` a target, `fill` a field with `value`, `press`
 * a key (on the focused element, or on a target), `waitFor` a target to show. Anything a step
 * cannot reach belongs in the playground's sample data, not in a script.
 */
export const shotStepSchema = z.union([
  z.strictObject({ click: shotTargetSchema }),
  z.strictObject({
    fill: z.strictObject({ ...targetFields, value: z.string() }).superRefine(oneTarget),
  }),
  z.strictObject({
    press: z.union([words, z.strictObject({ ...targetFields, key: words }).superRefine(oneTarget)]),
  }),
  z.strictObject({ waitFor: shotTargetSchema }),
]);
export type ShotStep = z.output<typeof shotStepSchema>;

/** Stands in for the app's address when a scene path is resolved: no path can name it. */
const appAddress = 'http://app.invalid';

/**
 * Whether a scene path stays a page of the app. A URL parser drops tabs and line breaks, so
 * `/<tab>/example.com` would open another site: control characters are refused, and what is left
 * has to resolve to the app's own origin.
 */
function staysInApp(path: string): boolean {
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  try {
    return new URL(path, appAddress).origin === appAddress;
  } catch {
    return false;
  }
}

/** One scene: a page of the running app, optional steps, and the shots to take of it. */
export const sceneSchema = z.strictObject({
  /** The scene's part of the file names: lowercase words joined by `-`. */
  name: z
    .string()
    .regex(sceneNamePattern, 'Use lowercase words joined by "-", such as "overview".'),
  /** The page's path in the app, such as `/notes`. */
  path: z
    .string()
    .regex(/^\/(?![/\\])/, { message: 'Use a path that starts with one "/".', abort: true })
    .refine(
      staysInApp,
      'Use a path inside the app, without a tab, a line break or another control character.',
    ),
  /** What the pictures show, in a few words: the alt text and the overview sheet's label. */
  caption: words.optional(),
  steps: z.array(shotStepSchema).default([]),
  /** The shots of this scene; without it the scene gets its sort's standard set. */
  shots: z
    .array(z.enum(shotIds as [ShotId, ...ShotId[]]))
    .min(1)
    .optional(),
  /** Take the whole page instead of the window. */
  fullPage: z.boolean().default(false),
  /** Keep toasts in the picture; without it the picture waits until they have left. */
  keepToasts: z.boolean().default(false),
});
export type Scene = z.output<typeof sceneSchema>;

/** `marketplace/shots.json`. */
export const shotsFileSchema = z
  .strictObject({
    $schema: z.string().optional(),
    scenes: z.array(sceneSchema).default([]),
  })
  .superRefine((file, context) => {
    file.scenes.forEach((scene, index) => {
      if (file.scenes.findIndex((entry) => entry.name === scene.name) !== index)
        context.addIssue({
          code: 'custom',
          path: ['scenes', index, 'name'],
          message: `Scene "${scene.name}" is listed twice.`,
        });
    });
  });
export type ShotsFile = z.output<typeof shotsFileSchema>;

/** One picture to take. */
export type PlannedShot = {
  /** Its running number over all scenes: the file name's start. */
  readonly index: number;
  /** The listing's path of the file: `screenshots/NN-<scene>-<size>[-dark].png`. */
  readonly file: string;
  readonly id: ShotId;
  readonly scene: string;
  readonly path: string;
  readonly caption?: string;
  readonly steps: readonly ShotStep[];
  readonly size: PictureSize;
  readonly dark: boolean;
  /** The window in CSS pixels and the device scale: the file is `viewport × scale` pixels. */
  readonly viewport: { readonly width: number; readonly height: number };
  readonly scale: number;
  readonly fullPage: boolean;
  readonly keepToasts: boolean;
};

/**
 * The pictures a scene list asks for, in order, with their standard file names. A scene without
 * `shots` gets the standard set of its position for the item's sort (`standardShots`). The
 * numbering covers every scene, so taking only some of them later keeps the other names.
 * `problems` says what the standard refuses (more pictures than a page shows).
 */
export function planShots(
  file: ShotsFile,
  { sort, scale }: { sort: ItemSort; scale?: 1 | 2 },
): { shots: PlannedShot[]; problems: string[] } {
  const shots: PlannedShot[] = [];
  file.scenes.forEach((scene, position) => {
    for (const id of [...new Set(scene.shots ?? standardShots(sort, position))]) {
      const { size, dark } = shotOf(id);
      const { width, height, scale: standardScale } = pictureSizes[size];
      const index = shots.length + 1;
      shots.push({
        index,
        file: `screenshots/${pictureFileName({ index, scene: scene.name, size, dark })}`,
        id,
        scene: scene.name,
        path: scene.path,
        ...(scene.caption ? { caption: scene.caption } : {}),
        steps: scene.steps,
        size,
        dark,
        viewport: { width, height },
        // `large` is written at scale 1 whatever is asked: it is already 1920 pixels wide.
        scale: Math.min(scale ?? standardScale, standardScale),
        fullPage: scene.fullPage,
        keepToasts: scene.keepToasts,
      });
    }
  });
  const problems =
    shots.length > pictureLimits.count
      ? [
          `The scenes ask for ${shots.length} pictures; a page shows at most ${pictureLimits.count}. Give scenes a shorter "shots" list.`,
        ]
      : [];
  return { shots, problems };
}

/**
 * Where `@bitakit/shell` lists the themes people choose from (Settings → Themes), and the label
 * its theme menu shows until another theme is chosen. A theme's scene starts there.
 */
export const themeSettingsPath = '/settings/theme';
const defaultThemeLabel = 'App default';

/**
 * The steps that choose a theme by its name under Settings → Themes: open the theme menu, which
 * shows the default theme, and click the theme. The choice applies to the whole page at once,
 * so the picture shows the theme on Shell's frame, the settings and the live preview. The menu
 * entry is matched by its exact text: a menu item's name also carries its source ("Plugin"), and
 * a part of a name ("Ocean") would match other themes too ("Ocean Blue").
 */
export function themeSteps(name: string): ShotStep[] {
  return [
    { click: { role: 'button', name: defaultThemeLabel } },
    { click: { text: name, exact: true } },
    { waitFor: { role: 'button', name } },
  ];
}

type SkeletonScene = {
  name: string;
  path: string;
  caption?: string;
  steps?: ShotStep[];
  shots?: ShotId[];
};

/**
 * A first scene list for a package: its main page as `overview` and, when it has settings, its
 * settings page. `pages` are the paths of its own pages (`/notes`, `/notes/archive`), the first
 * being the main one. A path with a dynamic segment (`/notes/[id]`) is a pattern, not an address
 * a browser can open, so it is never a scene; the first page without one is the main page.
 * `settingsPath` is the settings page's own URL segment when the package sets one (the provides
 * record's `settingsPath`); without it the page is `/settings/<pluginId>`.
 *
 * `themes` (the provides record's `themes`) is for an item of the sort `theme`: one scene per
 * theme at Settings → Themes (`themeSettingsPath`) with the steps that choose it
 * (`themeSteps`), `theme` for the first and `theme-2`, `theme-3`, … for the others, as many as
 * the page's pictures allow. Empty for an item without a screen.
 */
export function shotsSkeleton({
  pluginId,
  pages = [],
  settings = false,
  settingsPath,
  themes = [],
}: {
  pluginId: string;
  pages?: readonly string[];
  settings?: boolean;
  settingsPath?: string;
  themes?: readonly { readonly id: string; readonly name: string }[];
}): { scenes: SkeletonScene[] } {
  const scenes: SkeletonScene[] = [];
  // The first theme gets the standard set of a main scene, every further one a laptop picture.
  const room = pictureLimits.count - standardShots('theme', 0).length + 1;
  themes.slice(0, Math.max(0, room)).forEach((theme, index) =>
    scenes.push({
      name: index === 0 ? 'theme' : `theme-${index + 1}`,
      path: themeSettingsPath,
      caption: `The ${theme.name} theme, chosen under Settings → Themes`,
      steps: themeSteps(theme.name),
    }),
  );
  const main = pages.find((page) => page && !page.includes('['));
  if (main) scenes.push({ name: 'overview', path: main });
  const segment = settingsPath || pluginId;
  if (settings && segment)
    scenes.push({ name: 'settings', path: `/settings/${segment}`, shots: ['laptop'] });
  return { scenes };
}
