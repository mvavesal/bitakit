# @bitakit/marketplace-format

The BitaKit marketplace format and its page standard, without React and without Node APIs. One
package holds the rules every marketplace part reads, so the command line, a marketplace's
website and its MCP server agree on them:

- the **format**: the records of a catalog (listings, item pages, product profiles, kinds,
  curation), the install steps and the starter rules;
- the **page standard**: the picture sizes, the set of pictures per sort of item, the file
  names, the cover, the word limits;
- the **scene list** of the pictures command (`marketplace/shots.json`) and its plan;
- the **build record** of what a package offers (`dist/plugin.provides.json`) and the tables
  made from it;
- the **page check**: what an item page still lacks, as findings with stable names;
- the **outlines** of an item's documents and the **publishing guide**, the texts of the agent
  skill `bitakit-plugin-publishing`.

## Who uses it

| User                   | Uses                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `@bitakit/marketplace` | Re-exports the format, beside its catalog check, API client and UI                  |
| `@bitakit/cli`         | Runs the page check, plans the pictures, writes the outlines and installs the skill |
| A marketplace's server | Can apply the same check and serve the guide by topic, for example over MCP         |
| Your own tool          | Anything that reads or writes a listing, a scene list or a page text outside an app |

Building a plugin package's page needs no import: run `npx bitakit marketplace init`,
`npx bitakit marketplace shots` and `npx bitakit marketplace check` from `@bitakit/cli`.

## Entry points

| Import                                 | Holds                                                              |
| -------------------------------------- | ------------------------------------------------------------------ |
| `@bitakit/marketplace-format`          | Everything below                                                   |
| `@bitakit/marketplace-format/standard` | The page standard alone: plain values and functions, no dependency |
| `@bitakit/marketplace-format/guide`    | The publishing guide: the skill's files and the texts by topic     |

## The page standard

```ts
import {
  coverStandard,
  itemSortOf,
  pictureSizes,
  standardShots,
  wordLimits,
} from '@bitakit/marketplace-format/standard';

pictureSizes.phone; // { width: 390, height: 844, scale: 2, label: 'Phone' }
coverStandard; // { width: 1280, height: 640, scale: 2 }
wordLimits.summary; // { min: 40, max: 120 }

const sort = itemSortOf({ fills: ['shell.navigation'], pages: 1 }); // 'feature'
standardShots(sort, 0); // ['laptop', 'laptop-dark', 'tablet', 'phone']
standardShots(sort, 1); // ['laptop']
itemSortOf({ themes: 1 }); // 'theme'
itemSortOf({ skills: 1 }); // 'skill'
```

| Size     | Window      | Scale |
| -------- | ----------- | ----- |
| `phone`  | 390 × 844   | 2     |
| `tablet` | 820 × 1180  | 2     |
| `laptop` | 1440 × 900  | 2     |
| `large`  | 1920 × 1080 | 1     |

Every size exists in light and in dark (`laptop`, `laptop-dark`, …). A picture file is named
`NN-<scene>-<size>[-dark].png`; `pictureFileName` writes such a name, `parsePictureName` reads
one and `pictureShape` says which size a file's pixels are.

## Plan the pictures

```ts
import { planShots, shotsFileSchema } from '@bitakit/marketplace-format';

const file = shotsFileSchema.parse({
  scenes: [
    { name: 'overview', path: '/price-badge', caption: 'A price in the chosen currency' },
    { name: 'settings', path: '/settings/price-badge', shots: ['laptop'] },
  ],
});
const { shots, problems } = planShots(file, { sort: 'feature' });

shots.map((shot) => shot.file);
// ['screenshots/01-overview-laptop.png', 'screenshots/02-overview-laptop-dark.png',
//  'screenshots/03-overview-tablet.png', 'screenshots/04-overview-phone.png',
//  'screenshots/05-settings-laptop.png']
shots[0].viewport; // { width: 1440, height: 900 }
shots[0].scale; // 2
problems; // [] (more than 10 pictures would be named here)
```

The plan is data; taking the pictures is the caller's part (`npx bitakit marketplace shots` does
it with Playwright).

## Check a page

```ts
import { checkItemPage } from '@bitakit/marketplace-format';

const { ready, findings } = checkItemPage({
  sort: 'feature',
  // The listing as it would be handed in.
  listing,
  // Pixel sizes and bytes of the page's files, by the listing's path.
  files: {
    'cover.png': { width: 2560, height: 1280, bytes: 240_000 },
    'screenshots/01-overview-laptop.png': { width: 2880, height: 1800, bytes: 180_000 },
  },
  text: { content: readme },
  package: { name: 'price-badge', plugin: true, keywords: ['prices'], repository: true },
});

for (const { name, level, message, fix } of findings)
  console.log(`${level} ${name}: ${message} ${fix}`);
// standard icon-missing: The item has no icon; cards and the item page show a letter instead. Add …
```

- A finding has a stable `name`, a `level`, a `message` about this page and the `fix`.
- Levels: `error` (the format or a marketplace refuses the hand-in), `standard` (below the page
  standard), `tip`, `note`. `ready` is true when no `error` and no `standard` finding is left.
- The check reads data, never files: the caller gathers the listing, the text and the files'
  sizes. What it is not given, it does not judge.
- `findingCatalog` lists every finding with its level, meaning and fix.

## The rest

- `providesSchema`, `whatYouGetTable`, `configurationTable`, `fillGeneratedBlocks`: what a
  package offers, and the two tables of a page text that are generated from it between
  `generatedBlocks` markers.
- `packageContains(slots, provides)` returns counts and optional agent skill names and descriptions.
  Supply the verified npm build records and store the result on the listing.
- `skillNameSchema`, `skillFrontmatterSchema`, `skillLimits`, `reservedSkillNames`: the agent
  skills a package ships (`skills/<name>/SKILL.md`, the Agent Skills format).
- `pageOutline`, `howToOutline`, `listingSkeleton`: the skeletons of an item's documents.
- `publishingSkillFiles`, `guideTopics`: the publishing guide as files and by topic. The texts
  are the Markdown files in this package's `skill/` folder.
- `listingSchema`, `pageSchema`, `installSteps`, `jsonSchemas` and the other format exports are
  described in the README of `@bitakit/marketplace`.

See `AGENTS.md` for the details and the rules.
