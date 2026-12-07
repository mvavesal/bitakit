// The page standard, version 1: what a good item page shows and says. One written standard that
// the pictures command, the page check, the publishing guide, a marketplace and its MCP server
// all read. No zod and no Node APIs here, so pages and tools can import it alone
// (`@bitakit/marketplace-format/standard`).

/** The version of the page standard these values belong to. */
export const pageStandardVersion = 1;

/**
 * The picture sizes: the window a picture is taken in (CSS pixels) and the device scale it is
 * written at. A file is `width × scale` by `height × scale` pixels; scale 1 files of a size are
 * valid too. `large` is optional everywhere.
 */
export const pictureSizes = Object.freeze({
  phone: Object.freeze({ width: 390, height: 844, scale: 2, label: 'Phone' }),
  tablet: Object.freeze({ width: 820, height: 1180, scale: 2, label: 'Tablet' }),
  laptop: Object.freeze({ width: 1440, height: 900, scale: 2, label: 'Laptop' }),
  large: Object.freeze({ width: 1920, height: 1080, scale: 1, label: 'Large screen' }),
} as const);
export type PictureSize = keyof typeof pictureSizes;
export const pictureSizeNames = Object.freeze(Object.keys(pictureSizes) as PictureSize[]);

/** Words a file name may use for a size besides its own name: `-wide` is a laptop picture. */
export const pictureSizeWords: Readonly<Record<string, PictureSize>> = Object.freeze({
  phone: 'phone',
  tablet: 'tablet',
  laptop: 'laptop',
  wide: 'laptop',
  large: 'large',
});

/** One picture of a scene: a size, in light or in dark (`laptop`, `laptop-dark`, `phone`, …). */
export type ShotId = PictureSize | `${PictureSize}-dark`;
export const shotIds = Object.freeze(
  pictureSizeNames.flatMap((size) => [size, `${size}-dark`] as ShotId[]),
);

/** The size and the light or dark of a shot id. */
export function shotOf(id: ShotId): { size: PictureSize; dark: boolean } {
  const dark = id.endsWith('-dark');
  return { size: (dark ? id.slice(0, -'-dark'.length) : id) as PictureSize, dark };
}

/**
 * The instant every picture's page believes it is, so a date in a picture is the same on every
 * run and on every item's page.
 */
export const pictureClock = '2026-01-15T10:00:00Z';

/** What a page shows at most, and when a picture file counts as heavy. */
export const pictureLimits = Object.freeze({
  /** Pictures on one page. */
  count: 10,
  /**
   * Bytes of one picture file. A marketplace takes 25 MB for all files of a page besides its
   * videos, so ten pictures of this size still fit beside the cover and the text.
   */
  bytes: 2 * 1024 * 1024,
});

/** The cover: 2:1, at least 1280 × 640 (the size of BitaKit's package cards), written at scale 2. */
export const coverStandard = Object.freeze({ width: 1280, height: 640, scale: 2 });

/** The lengths of a page's words, in characters. */
export const wordLimits = Object.freeze({
  title: Object.freeze({ max: 30 }),
  /** One sentence that says what a person can do with the item. */
  summary: Object.freeze({ min: 40, max: 120 }),
  /** The page text (`marketplace/README.md`). */
  text: Object.freeze({ min: 800, max: 6000 }),
  /** Lines of `needs.setup`; more than this belongs in the text's "Set it up" section. */
  setupSteps: 6,
});

/**
 * The sorts of item the standard tells apart. A package's sort is read from what it ships, the
 * way `contains` is (`itemSortOf`); it is never typed.
 */
export const itemSorts = Object.freeze([
  'feature',
  'app-layout',
  'sign-in',
  'error-pages',
  'theme',
  'skill',
  'headless',
  'starter',
] as const);
export type ItemSort = (typeof itemSorts)[number];

type PictureSet = {
  readonly label: string;
  /**
   * The standard shots of each scene, by the scene's position; the last entry repeats for every
   * further scene. Empty: the sort needs no picture.
   */
  readonly scenes: readonly (readonly ShotId[])[];
  /** What the page check asks of the pictures. */
  readonly requires: {
    readonly pictures: boolean;
    readonly phone: boolean;
    readonly dark: boolean;
  };
};

const everything = Object.freeze({ pictures: true, phone: true, dark: true });
const mainAndFurther = (main: readonly ShotId[]): readonly (readonly ShotId[])[] =>
  Object.freeze([Object.freeze([...main]), Object.freeze(['laptop'] as ShotId[])]);

/**
 * The pictures of each sort, in order. The first picture is the one cards and the cover use.
 * A feature's main scene is shown on a laptop in light and dark, a tablet and a phone, each
 * further scene (settings, a dialog) on a laptop. Error pages show one screen per scene: not
 * found, error, forbidden. A theme's main scene is an app with the theme chosen, on a laptop and
 * a phone, each in light and dark; a further theme of the same package on a laptop. An item
 * without a screen of its own needs no picture: an agent skill (its page shows its cover and its
 * text) and a headless package.
 */
export const pictureSets: Readonly<Record<ItemSort, PictureSet>> = Object.freeze({
  feature: Object.freeze({
    label: 'Feature with pages',
    scenes: mainAndFurther(['laptop', 'laptop-dark', 'tablet', 'phone']),
    requires: everything,
  }),
  'app-layout': Object.freeze({
    label: 'App layout',
    scenes: mainAndFurther(['laptop', 'laptop-dark', 'tablet', 'phone']),
    requires: everything,
  }),
  'sign-in': Object.freeze({
    label: 'Sign-in look',
    scenes: mainAndFurther(['laptop', 'laptop-dark', 'phone']),
    requires: everything,
  }),
  'error-pages': Object.freeze({
    label: 'Error pages',
    scenes: Object.freeze([
      Object.freeze(['laptop'] as ShotId[]),
      Object.freeze(['laptop-dark'] as ShotId[]),
      Object.freeze(['phone'] as ShotId[]),
      Object.freeze(['laptop'] as ShotId[]),
    ]),
    requires: everything,
  }),
  theme: Object.freeze({
    label: 'Theme',
    scenes: mainAndFurther(['laptop', 'laptop-dark', 'phone', 'phone-dark']),
    requires: everything,
  }),
  skill: Object.freeze({
    label: 'Skill',
    scenes: Object.freeze([Object.freeze(['laptop'] as ShotId[])]),
    requires: Object.freeze({ pictures: false, phone: false, dark: false }),
  }),
  headless: Object.freeze({
    label: 'No screen of its own',
    scenes: Object.freeze([Object.freeze(['laptop'] as ShotId[])]),
    requires: Object.freeze({ pictures: false, phone: false, dark: false }),
  }),
  starter: Object.freeze({
    label: 'Starter',
    scenes: mainAndFurther(['laptop', 'laptop-dark', 'phone']),
    requires: everything,
  }),
});

/** The standard shots of the scene at `position` (0 is the main scene) for a sort. */
export function standardShots(sort: ItemSort, position: number): readonly ShotId[] {
  const { scenes } = pictureSets[sort];
  return scenes[Math.min(position, scenes.length - 1)] ?? [];
}

/** The replaceable parts that make a package a sort, most specific first. */
const sortParts: readonly (readonly [ItemSort, (slot: string) => boolean])[] = [
  ['app-layout', (slot) => slot === 'layout.app'],
  [
    'sign-in',
    (slot) =>
      slot === 'layout.auth' ||
      /^screen\.(sign-in|sign-up|forgot-password|reset-password|reset-link-sent|verify-email|two-factor)$/.test(
        slot,
      ),
  ],
  [
    'error-pages',
    (slot) => slot === 'layout.error' || /^screen\.(not-found|error|forbidden)$/.test(slot),
  ],
];

/**
 * An item's sort from what it ships: an app handed in as a starter is a `starter`; a package
 * that fills the app's frame is an `app-layout`, one that fills sign-in frames or screens a
 * `sign-in` look, one that fills error screens `error-pages`; any other package with pages (its
 * own or a settings page) is a `feature`; one without pages that ships themes is a `theme`, one
 * that ships agent skills and nothing of these is a `skill`, and one without any of these is
 * `headless`. A feature or a frame that also ships a theme or a skill keeps its sort (its "What
 * you get" table names them). `fills` are the slot names its components go into
 * (`dist/plugin.slots.json` contributions), `themes` and `skills` the numbers of themes and agent
 * skills it ships (`themes` and `skills` of `dist/plugin.provides.json`).
 */
export function itemSortOf(item: {
  readonly starter?: boolean;
  readonly fills?: readonly string[];
  readonly pages?: number;
  readonly themes?: number;
  readonly skills?: number;
}): ItemSort {
  if (item.starter) return 'starter';
  const fills = item.fills ?? [];
  for (const [sort, matches] of sortParts) if (fills.some(matches)) return sort;
  if ((item.pages ?? 0) > 0) return 'feature';
  if ((item.themes ?? 0) > 0) return 'theme';
  return (item.skills ?? 0) > 0 ? 'skill' : 'headless';
}

/** A scene or file-name part: lowercase words joined by `-`. */
export const sceneNamePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** What a standard picture file name says. */
export type PictureName = {
  /** The running number that orders the pictures (`01`, `02`, …). */
  readonly index: number;
  readonly scene: string;
  readonly size: PictureSize;
  readonly dark: boolean;
};

/**
 * The standard file name of a picture: `NN-<scene>-<size>[-dark].png`, for example
 * `02-overview-laptop-dark.png`.
 */
export function pictureFileName(name: PictureName, extension = 'png'): string {
  return `${String(name.index).padStart(2, '0')}-${name.scene}-${name.size}${name.dark ? '-dark' : ''}.${extension}`;
}

/**
 * What a picture's file name says, or undefined when it is not a standard name. The folder is
 * ignored; `-wide` reads as `laptop` (`pictureSizeWords`).
 */
export function parsePictureName(file: string): PictureName | undefined {
  const base = file.slice(file.lastIndexOf('/') + 1).replace(/\.[a-z0-9]+$/i, '');
  const match = /^(\d{1,3})-(.+)$/.exec(base);
  if (!match) return undefined;
  const parts = match[2]!.split('-');
  const dark = parts.at(-1) === 'dark';
  if (dark) parts.pop();
  const size = pictureSizeWords[parts.pop() ?? ''];
  const scene = parts.join('-');
  if (!size || !sceneNamePattern.test(scene)) return undefined;
  return { index: Number(match[1]), scene, size, dark };
}

/**
 * The standard size a picture's pixels are, at scale 1 or 2, or undefined for any other
 * dimensions. A whole-page picture is taller than its window, so `fullPage` matches the width
 * alone when the height is at least the window's.
 */
export function pictureShape(
  pixels: { readonly width: number; readonly height: number },
  { fullPage = false }: { fullPage?: boolean } = {},
): { size: PictureSize; scale: 1 | 2 } | undefined {
  for (const size of pictureSizeNames) {
    const { width, height } = pictureSizes[size];
    for (const scale of [1, 2] as const) {
      if (pixels.width !== width * scale) continue;
      if (pixels.height === height * scale || (fullPage && pixels.height > height * scale))
        return { size, scale };
    }
  }
  return undefined;
}
