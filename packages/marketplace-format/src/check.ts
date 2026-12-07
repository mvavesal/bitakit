import { listingSchema } from './listing.js';
import { pageSections, readPageText, type PageSectionId } from './page-text.js';
import {
  coverStandard,
  pageStandardVersion,
  parsePictureName,
  pictureLimits,
  pictureSets,
  pictureShape,
  pictureSizes,
  wordLimits,
  type ItemSort,
} from './standard.js';

// The page check: what an item page still lacks, as findings with stable names. The same list is
// shown in a terminal (`bitakit marketplace check`), on a marketplace's website and over MCP, so
// a person or an agent fixes by name. It reads plain data and no files: the caller gathers the
// listing, the text and the pictures' pixel sizes.

/**
 * How much a finding weighs. `error`: the format or a marketplace refuses the hand-in.
 * `standard`: the page is below the page standard (a draft is still accepted). `tip`: worth
 * doing. `note`: a fact to know, such as a version that is not on npm yet.
 */
export type FindingLevel = 'error' | 'standard' | 'tip' | 'note';

const sizeList = Object.entries(pictureSizes)
  .map(([name, size]) => `${name} ${size.width} × ${size.height}`)
  .join(', ');
const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const coverPixels = `${coverStandard.width * coverStandard.scale} × ${coverStandard.height * coverStandard.scale}`;

/**
 * Every finding the check knows: its level, what it means and how to fix it. The publishing
 * guide's list of checks is made from this record.
 */
export const findingCatalog = Object.freeze({
  'listing-invalid': {
    level: 'error',
    about: 'The listing does not follow the format, or package.json lacks what a listing needs.',
    fix: 'Correct the field the message names; facts such as the version come from package.json.',
  },
  'version-differs': {
    level: 'error',
    about: 'The listing and its artifact name different versions.',
    fix: 'Remove "version" and "artifact" from marketplace/listing.json: both are read from package.json.',
  },
  'not-a-plugin': {
    level: 'error',
    about: 'package.json has no "bitakit.plugin" entry, so apps cannot discover the package.',
    fix: 'Add "bitakit": { "plugin": "./plugin" } and the matching "exports" entry, then run bitakit build.',
  },
  'icon-missing': {
    level: 'standard',
    about: 'The item has no icon; cards and the item page show a letter instead.',
    fix: 'Add marketplace/icon.svg: a square SVG with one glyph on a tile, two colours, no text.',
  },
  'icon-not-square': {
    level: 'standard',
    about: 'The icon is not square.',
    fix: 'Give the icon the same width and height (for an SVG, a square viewBox).',
  },
  'cover-missing': {
    level: 'standard',
    about: 'The item has no cover; cards show a placeholder.',
    fix: `Add marketplace/cover.png at ${coverPixels} (${coverStandard.width} × ${coverStandard.height} at scale ${coverStandard.scale}).`,
  },
  'cover-ratio': {
    level: 'standard',
    about: 'The cover is not twice as wide as it is high (2:1).',
    fix: `Export the cover at ${coverPixels}.`,
  },
  'cover-small': {
    level: 'standard',
    about: `The cover is less than ${coverStandard.width} pixels wide.`,
    fix: `Export the cover at ${coverPixels}.`,
  },
  'pictures-missing': {
    level: 'standard',
    about: 'An item with a screen shows pictures, and the page has none.',
    fix: 'List the scenes in marketplace/shots.json and run npx bitakit marketplace shots.',
  },
  'pictures-no-phone': {
    level: 'standard',
    about: 'No picture shows the item on a phone.',
    fix: 'Add "phone" to a scene\'s shots in marketplace/shots.json (or remove its "shots" for the standard set) and run npx bitakit marketplace shots.',
  },
  'pictures-no-dark': {
    level: 'standard',
    about: 'No picture shows the item in dark.',
    fix: 'Add "laptop-dark" to a scene\'s shots in marketplace/shots.json (or remove its "shots" for the standard set) and run npx bitakit marketplace shots.',
  },
  'picture-size-unknown': {
    level: 'standard',
    about: 'A picture is not one of the standard sizes.',
    fix: `Take pictures with npx bitakit marketplace shots. The standard sizes are ${sizeList}, at scale 1 or 2.`,
  },
  'picture-heavy': {
    level: 'standard',
    about: `A picture file is larger than ${megabytes(pictureLimits.bytes)}.`,
    fix: 'Take it again with npx bitakit marketplace shots, or show less on the page (photographs and gradients make PNG files heavy).',
  },
  'pictures-too-many': {
    level: 'standard',
    about: `The page shows more than ${pictureLimits.count} pictures.`,
    fix: 'Give scenes a shorter "shots" list in marketplace/shots.json, or remove pictures from marketplace/screenshots/.',
  },
  'summary-default': {
    level: 'standard',
    about:
      "The summary is the generator's default and does not say what a person can do with the item.",
    fix: `Write one sentence of ${wordLimits.summary.min} to ${wordLimits.summary.max} characters as "summary" in marketplace/listing.json (or "description" in package.json).`,
  },
  'summary-short': {
    level: 'standard',
    about: `The summary is shorter than ${wordLimits.summary.min} characters.`,
    fix: 'Say in one sentence what a person can do with the item.',
  },
  'summary-long': {
    level: 'standard',
    about: `The summary is longer than ${wordLimits.summary.max} characters.`,
    fix: 'Keep one sentence; details belong in the page text.',
  },
  'title-long': {
    level: 'standard',
    about: `The title is longer than ${wordLimits.title.max} characters.`,
    fix: 'Shorten "title" in marketplace/listing.json (or "bitakit.title" in package.json).',
  },
  'text-is-package-readme': {
    level: 'standard',
    about:
      "The page text is the package's README, a reference for developers, not a page for someone choosing.",
    fix: 'Write marketplace/README.md from the page outline; npx bitakit marketplace init writes its skeleton.',
  },
  'text-short': {
    level: 'standard',
    about: `The page text is shorter than ${wordLimits.text.min} characters.`,
    fix: 'Fill the sections of the page outline: what it does, what you get, how to use it.',
  },
  'text-long': {
    level: 'standard',
    about: `The page text is longer than ${wordLimits.text.max} characters.`,
    fix: 'Move reference material to the documentation and link it with "docs".',
  },
  'text-section-missing:what-you-get': {
    level: 'standard',
    about: 'The page text has no "What you get" section.',
    fix: 'Add "## What you get" with the generated table; npx bitakit marketplace init fills it from the build.',
  },
  'text-section-missing:set-it-up': {
    level: 'standard',
    about: 'The listing names setup steps, and the page text has no "Set it up" section.',
    fix: 'Add "## Set it up" and explain each step: where a value comes from, what it is for.',
  },
  'text-section-missing:how-to-use': {
    level: 'standard',
    about: 'The page text has no "How to use it" section.',
    fix: 'Add "## How to use it" with two to five steps a person does, and a picture.',
  },
  'text-picture-not-listed': {
    level: 'standard',
    about:
      "The page text shows a picture the listing does not name; a marketplace shows only the listing's pictures.",
    fix: 'Use a picture of marketplace/screenshots/ (written as screenshots/<file>), or remove it from the text.',
  },
  'text-raw-html': {
    level: 'standard',
    about: 'The page text holds raw HTML, which a marketplace drops.',
    fix: 'Write it in Markdown (tables, lists and links render).',
  },
  'text-repeats-install': {
    level: 'standard',
    about:
      'The page text repeats an install command; a marketplace generates the install steps from the listing.',
    fix: 'Remove the command from the text.',
  },
  'permissions-unexplained': {
    level: 'standard',
    about: 'The package adds permissions, and the page text does not say what each is for.',
    fix: 'Add "## Permissions" with one line per resource that says why the package needs it.',
  },
  'setup-undeclared': {
    level: 'standard',
    about:
      'The page text has a "Set it up" section, and the listing names no setup step, so the install steps leave it out.',
    fix: `Add the steps to "needs": { "setup": [...] } in marketplace/listing.json: up to ${wordLimits.setupSteps} lines, one step each, in the imperative.`,
  },
  'agents-guide-not-shipped': {
    level: 'tip',
    about:
      'The published package has no AGENTS.md, so an agent that builds an app with it gets no guide.',
    fix: 'Keep an AGENTS.md at the package root and add it (and CLAUDE.md) to "files" in package.json.',
  },
  'keywords-missing': {
    level: 'tip',
    about: 'package.json has no keywords; search finds an item by them.',
    fix: 'Add "keywords" that say what the item is for.',
  },
  'repository-missing': {
    level: 'tip',
    about: 'package.json names no repository.',
    fix: 'Add "repository" so people can read the source and report problems.',
  },
  'docs-missing': {
    level: 'tip',
    about: 'The item has no documentation link.',
    fix: 'Set "homepage" in package.json to an https address, or "docs" in marketplace/listing.json.',
  },
  'not-on-npm': {
    level: 'note',
    about:
      'This version is not on npm yet; a marketplace lists a package once it is published there.',
    fix: 'Publish the package to npm (a person does that), then hand it in.',
  },
} as const satisfies Record<string, { level: FindingLevel; about: string; fix: string }>);
export type FindingName = keyof typeof findingCatalog;

/** One finding: its stable name, its level, what is wrong here and how to fix it. */
export type Finding = {
  readonly name: FindingName;
  readonly level: FindingLevel;
  readonly message: string;
  readonly fix: string;
  /** The files it is about, as the listing names them. */
  readonly files?: readonly string[];
};

/** What the check reads. Everything but the listing and the sort is optional knowledge. */
export type PageCheckInput = {
  /** The listing as it would be handed in (a package's completed `marketplace/listing.json`). */
  readonly listing: unknown;
  readonly sort: ItemSort;
  /**
   * Fields the hand-in fills later, so their absence is no error: `id` before the first publish
   * asked for the item id, `integrity` while the version is not on npm, `artifact` for a starter,
   * whose archive is packed when it is handed in.
   */
  readonly pending?: readonly ('id' | 'integrity' | 'artifact')[];
  /** Pixel sizes and bytes of the page's files, by the listing's path. Unknown ones are skipped. */
  readonly files?: Readonly<
    Record<string, { readonly width?: number; readonly height?: number; readonly bytes?: number }>
  >;
  /** The page text; `packageReadme` when it is the package's own README. */
  readonly text?: { readonly content: string; readonly packageReadme?: boolean };
  /** What `package.json` and the package folder say. */
  readonly package?: {
    readonly name?: string;
    /** Whether it has a `bitakit.plugin` entry; leave out for an item that is no npm package. */
    readonly plugin?: boolean;
    /** Whether AGENTS.md exists and "files" ships it. */
    readonly agentsGuide?: boolean;
    readonly keywords?: readonly string[];
    readonly repository?: boolean;
  };
  /** Whether this version is on npm; leave out when that was not asked. */
  readonly onNpm?: boolean;
  /** Problems another reader found (package.json, a named file that is missing): errors. */
  readonly issues?: readonly { readonly source?: string; readonly message: string }[];
};

export type PageCheck = {
  /** The page standard's version these findings follow. */
  readonly standard: number;
  readonly sort: ItemSort;
  /** True when no error and no standard finding is left. */
  readonly ready: boolean;
  readonly findings: readonly Finding[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const texts = (value: unknown) =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

/** A summary the generator wrote: "<Name> plugin for BitaKit apps." */
const defaultSummary = /\bplugin for BitaKit apps\.?$/i;
/** A command that adds a package with a package manager. */
const installCommand = /\b(?:npm\s+(?:install|i|add)|pnpm\s+add|yarn\s+add|bun\s+add)\s+\S/;

/**
 * Checks an item page against the format and the page standard. Answers every finding, errors
 * first, and `ready` when neither an error nor a standard finding is left; tips and notes never
 * stand in the way. A draft is accepted whatever this says: the findings are the bar of a good
 * page, shown to the publisher and to the reviewer.
 */
export function checkItemPage(input: PageCheckInput): PageCheck {
  const findings: Finding[] = [];
  const add = (name: FindingName, message?: string, files?: readonly string[]) => {
    const { level, about, fix } = findingCatalog[name];
    findings.push({ name, level, message: message ?? about, fix, ...(files ? { files } : {}) });
  };
  const listing = isRecord(input.listing) ? input.listing : {};
  const pending = new Set(input.pending ?? []);
  const measured = input.files ?? {};
  const set = pictureSets[input.sort];

  // Errors: what the format and a marketplace refuse.
  for (const issue of input.issues ?? [])
    add('listing-invalid', issue.source ? `${issue.source}: ${issue.message}` : issue.message);
  const artifact = isRecord(listing.artifact) ? listing.artifact : {};
  const candidate = {
    ...listing,
    ...(pending.has('id') ? { id: 'publisher/item' } : {}),
    ...(pending.has('integrity') && artifact.type === 'npm' && artifact.integrity === undefined
      ? { artifact: { ...artifact, integrity: 'sha512-pending' } }
      : {}),
    ...(pending.has('artifact') && listing.artifact === undefined
      ? {
          artifact: {
            type: 'file',
            path: 'starter.tgz',
            format: 'bitakit.starter@1',
            sha256: '0'.repeat(64),
          },
        }
      : {}),
  };
  const parsed = listingSchema.safeParse(candidate);
  if (!parsed.success)
    for (const issue of parsed.error.issues)
      add('listing-invalid', `${issue.path.join('.') || 'listing'}: ${issue.message}`);
  if (
    artifact.type === 'npm' &&
    text(artifact.version) !== undefined &&
    text(listing.version) !== undefined &&
    artifact.version !== listing.version
  )
    add(
      'version-differs',
      `The listing says version ${String(listing.version)}, its artifact ${String(artifact.version)}.`,
    );
  if (input.package?.plugin === false) add('not-a-plugin');

  // Icon and cover.
  const icon = text(listing.icon);
  if (!icon) add('icon-missing');
  else {
    const size = measured[icon];
    if (size?.width && size.height && size.width !== size.height)
      add('icon-not-square', `The icon is ${size.width} × ${size.height}; an icon is square.`, [
        icon,
      ]);
  }
  const cover = text(listing.cover);
  if (!cover) add('cover-missing');
  else {
    const size = measured[cover];
    if (size?.width && size.height) {
      const ratio = size.width / size.height;
      const wanted = coverStandard.width / coverStandard.height;
      if (Math.abs(ratio - wanted) > 0.01)
        add(
          'cover-ratio',
          `The cover is ${size.width} × ${size.height}; a cover is twice as wide as it is high (2:1).`,
          [cover],
        );
      else if (size.width < coverStandard.width)
        add(
          'cover-small',
          `The cover is ${size.width} pixels wide; at least ${coverStandard.width}.`,
          [cover],
        );
    }
  }

  // Pictures.
  const images = texts(listing.images);
  const shapes = images.map((file) => {
    const size = measured[file];
    return {
      file,
      name: parsePictureName(file),
      shape:
        size?.width && size.height
          ? pictureShape({ width: size.width, height: size.height }, { fullPage: true })
          : undefined,
      measured: Boolean(size?.width && size.height),
      pixels: size?.width && size.height ? `${size.width} × ${size.height}` : undefined,
      bytes: size?.bytes,
    };
  });
  if (!images.length) {
    if (set.requires.pictures)
      add(
        'pictures-missing',
        `The page shows no pictures. This sort of item (${set.label.toLowerCase()}) needs them.`,
      );
  } else {
    const sizeOf = (entry: (typeof shapes)[number]) => entry.shape?.size ?? entry.name?.size;
    if (set.requires.phone && !shapes.some((entry) => sizeOf(entry) === 'phone'))
      add('pictures-no-phone');
    if (set.requires.dark && !shapes.some((entry) => entry.name?.dark)) add('pictures-no-dark');
    for (const entry of shapes) {
      if (entry.measured && !entry.shape)
        add(
          'picture-size-unknown',
          `${entry.file} is ${entry.pixels}, which is no standard size.`,
          [entry.file],
        );
      if (entry.bytes !== undefined && entry.bytes > pictureLimits.bytes)
        add(
          'picture-heavy',
          `${entry.file} has ${megabytes(entry.bytes)}; a picture holds at most ${megabytes(pictureLimits.bytes)}.`,
          [entry.file],
        );
    }
    if (images.length > pictureLimits.count)
      add(
        'pictures-too-many',
        `The page shows ${images.length} pictures; at most ${pictureLimits.count}.`,
      );
  }

  // Words.
  const summary = text(listing.summary)?.trim() ?? '';
  if (summary) {
    if (defaultSummary.test(summary)) add('summary-default');
    else if (summary.length < wordLimits.summary.min)
      add(
        'summary-short',
        `The summary has ${summary.length} characters; at least ${wordLimits.summary.min}.`,
      );
    else if (summary.length > wordLimits.summary.max)
      add(
        'summary-long',
        `The summary has ${summary.length} characters; at most ${wordLimits.summary.max}.`,
      );
  }
  const title = text(listing.title)?.trim() ?? '';
  if (title.length > wordLimits.title.max)
    add('title-long', `The title has ${title.length} characters; at most ${wordLimits.title.max}.`);

  // The page text.
  const needs = isRecord(listing.needs) ? listing.needs : {};
  const setup = texts(needs.setup);
  const permissions = isRecord(listing.permissions) ? listing.permissions : {};
  const added = isRecord(permissions.adds) ? Object.keys(permissions.adds) : [];
  if (input.text?.packageReadme) add('text-is-package-readme');
  else if (input.text) {
    const page = readPageText(input.text.content);
    if (page.length < wordLimits.text.min)
      add(
        'text-short',
        `The page text has ${page.length} characters; at least ${wordLimits.text.min}.`,
      );
    else if (page.length > wordLimits.text.max)
      add(
        'text-long',
        `The page text has ${page.length} characters; at most ${wordLimits.text.max}.`,
      );
    const has = (id: PageSectionId) => page.sections[id] !== undefined;
    if (!has('what-you-get')) add('text-section-missing:what-you-get');
    if (setup.length && !has('set-it-up')) add('text-section-missing:set-it-up');
    if (!has('how-to-use')) add('text-section-missing:how-to-use');
    if (!setup.length && page.sections['set-it-up']?.trim()) add('setup-undeclared');
    const listed = new Set([...images, ...(cover ? [cover] : []), ...(icon ? [icon] : [])]);
    const unlisted = [
      ...new Set(page.images.filter((image) => !listed.has(image.replace(/^\.\//, '')))),
    ];
    for (const image of unlisted)
      add(
        'text-picture-not-listed',
        `The page text shows ${image}, which the listing does not name; a marketplace shows only the listing's pictures.`,
        [image],
      );
    if (page.html.length) add('text-raw-html');
    if (page.code.some((code) => installCommand.test(code))) add('text-repeats-install');
    if (added.length) {
      const section = page.sections.permissions?.toLowerCase();
      const unexplained = added.filter((resource) => !section?.includes(resource.toLowerCase()));
      if (unexplained.length)
        add(
          'permissions-unexplained',
          `The package adds permissions (${unexplained.join(', ')}), and the page text does not say what ${unexplained.length === 1 ? 'it is' : 'each is'} for.`,
        );
    }
  }

  // Tips and notes.
  if (input.package) {
    if (input.package.agentsGuide === false) add('agents-guide-not-shipped');
    if (input.package.keywords !== undefined && !input.package.keywords.length)
      add('keywords-missing');
    if (input.package.repository === false) add('repository-missing');
  }
  if (!text(listing.docs)) add('docs-missing');
  if (input.onNpm === false) {
    const name = text(artifact.name) ?? input.package?.name;
    add(
      'not-on-npm',
      name && text(artifact.version)
        ? `${name}@${String(artifact.version)} is not on npm yet; a marketplace lists a package once it is published there.`
        : undefined,
    );
  }

  const order: Record<FindingLevel, number> = { error: 0, standard: 1, tip: 2, note: 3 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  return {
    standard: pageStandardVersion,
    sort: input.sort,
    ready: !findings.some((finding) => finding.level === 'error' || finding.level === 'standard'),
    findings,
  };
}

/** The outline sections a page of this item should have, for the outline and the guide. */
export function sectionsFor(item: {
  readonly setup?: boolean;
  readonly settings?: boolean;
  readonly permissions?: boolean;
}): PageSectionId[] {
  const wanted: Record<PageSectionId, boolean> = {
    'what-you-get': true,
    'set-it-up': Boolean(item.setup),
    'how-to-use': true,
    configuration: Boolean(item.settings),
    permissions: Boolean(item.permissions),
    'extend-it': true,
    'good-to-know': true,
    support: true,
  };
  return pageSections.filter((section) => wanted[section.id]).map((section) => section.id);
}
