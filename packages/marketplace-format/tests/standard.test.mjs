import assert from 'node:assert/strict';
import test from 'node:test';
import * as standard from '@bitakit/marketplace-format/standard';
import * as format from '@bitakit/marketplace-format';

const {
  coverStandard,
  itemSortOf,
  itemSorts,
  pageStandardVersion,
  parsePictureName,
  pictureFileName,
  pictureLimits,
  pictureSets,
  pictureShape,
  pictureSizeNames,
  pictureSizes,
  sceneNamePattern,
  shotIds,
  shotOf,
  standardShots,
  wordLimits,
} = standard;

test('the standard entry is the same module as the root exports and needs no schema library', async () => {
  for (const [name, value] of Object.entries(standard))
    assert.equal(format[name], value, `${name} is re-exported unchanged`);
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../dist/standard.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^import /m, 'pages and tools can import the standard alone');
});

test('page standard version 1: the four sizes, their windows and scales', () => {
  assert.equal(pageStandardVersion, 1);
  assert.deepEqual(pictureSizeNames, ['phone', 'tablet', 'laptop', 'large']);
  assert.deepEqual(
    pictureSizeNames.map((name) => [
      name,
      pictureSizes[name].width,
      pictureSizes[name].height,
      pictureSizes[name].scale,
    ]),
    [
      ['phone', 390, 844, 2],
      ['tablet', 820, 1180, 2],
      ['laptop', 1440, 900, 2],
      ['large', 1920, 1080, 1],
    ],
  );
  assert.ok(Object.isFrozen(pictureSizes) && Object.isFrozen(pictureSizes.phone));
});

test('every size is a shot in light and in dark', () => {
  assert.deepEqual(shotIds, [
    'phone',
    'phone-dark',
    'tablet',
    'tablet-dark',
    'laptop',
    'laptop-dark',
    'large',
    'large-dark',
  ]);
  assert.deepEqual(shotOf('laptop'), { size: 'laptop', dark: false });
  assert.deepEqual(shotOf('phone-dark'), { size: 'phone', dark: true });
  for (const id of shotIds) assert.ok(pictureSizes[shotOf(id).size], id);
});

test('the limits of pictures, the cover and the words', () => {
  assert.deepEqual(pictureLimits, { count: 10, bytes: 2 * 1024 * 1024 });
  assert.deepEqual(coverStandard, { width: 1280, height: 640, scale: 2 });
  assert.equal(coverStandard.width / coverStandard.height, 2, 'the cover is 2:1');
  assert.deepEqual(wordLimits, {
    title: { max: 30 },
    summary: { min: 40, max: 120 },
    text: { min: 800, max: 6000 },
    setupSteps: 6,
  });
});

test('the picture set of each sort, by the scene position', () => {
  assert.deepEqual(itemSorts, [
    'feature',
    'app-layout',
    'sign-in',
    'error-pages',
    'theme',
    'skill',
    'headless',
    'starter',
  ]);
  assert.deepEqual(Object.keys(pictureSets), [...itemSorts]);
  const full = ['laptop', 'laptop-dark', 'tablet', 'phone'];
  assert.deepEqual(standardShots('feature', 0), full);
  assert.deepEqual(standardShots('feature', 1), ['laptop']);
  assert.deepEqual(standardShots('feature', 7), ['laptop'], 'the last entry repeats');
  assert.deepEqual(standardShots('app-layout', 0), full);
  assert.deepEqual(standardShots('sign-in', 0), ['laptop', 'laptop-dark', 'phone']);
  assert.deepEqual(standardShots('starter', 0), ['laptop', 'laptop-dark', 'phone']);
  assert.deepEqual(standardShots('starter', 2), ['laptop']);
  // Error pages show one screen per scene: not found, error, forbidden.
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((position) => standardShots('error-pages', position)),
    [['laptop'], ['laptop-dark'], ['phone'], ['laptop'], ['laptop']],
  );
  // A theme shows the app with the theme chosen: laptop and phone, each light and dark.
  assert.deepEqual(standardShots('theme', 0), ['laptop', 'laptop-dark', 'phone', 'phone-dark']);
  assert.deepEqual(standardShots('theme', 1), ['laptop']);
  assert.equal(pictureSets.theme.label, 'Theme');
  // A skill has no screen: its page shows the cover and the text; pictures are optional.
  assert.equal(pictureSets.skill.label, 'Skill');
  assert.deepEqual(pictureSets.skill.requires, { pictures: false, phone: false, dark: false });
  assert.deepEqual(standardShots('headless', 0), ['laptop']);
  for (const sort of itemSorts) {
    const { requires, label } = pictureSets[sort];
    assert.ok(label, sort);
    assert.deepEqual(
      requires,
      sort === 'headless' || sort === 'skill'
        ? { pictures: false, phone: false, dark: false }
        : { pictures: true, phone: true, dark: true },
      sort,
    );
    // What a sort's own set asks for, its own scenes deliver.
    const shots = [0, 1, 2].flatMap((position) => standardShots(sort, position));
    if (requires.phone) assert.ok(shots.includes('phone'), `${sort} has a phone picture`);
    if (requires.dark)
      assert.ok(
        shots.some((id) => shotOf(id).dark),
        `${sort} has a dark picture`,
      );
  }
});

test('the sort is read from what a package ships, most specific first', () => {
  assert.equal(itemSortOf({}), 'headless');
  assert.equal(itemSortOf({ pages: 0, fills: ['shell.navigation'] }), 'headless');
  assert.equal(itemSortOf({ pages: 2 }), 'feature');
  assert.equal(itemSortOf({ pages: 1, fills: ['shell.header.end'] }), 'feature');
  // Themes without pages make a theme; a feature or a frame that ships a theme keeps its sort.
  assert.equal(itemSortOf({ themes: 1 }), 'theme');
  assert.equal(itemSortOf({ themes: 2, pages: 0, fills: ['shell.header.end'] }), 'theme');
  assert.equal(itemSortOf({ themes: 1, pages: 1 }), 'feature');
  assert.equal(itemSortOf({ themes: 1, fills: ['layout.app'] }), 'app-layout');
  assert.equal(itemSortOf({ themes: 1, fills: ['screen.sign-in'] }), 'sign-in');
  assert.equal(itemSortOf({ themes: 1, starter: true }), 'starter');
  assert.equal(itemSortOf({ themes: 0 }), 'headless');
  // Skills and nothing else make a skill; anything with a screen or a theme keeps its sort.
  assert.equal(itemSortOf({ skills: 1 }), 'skill');
  assert.equal(itemSortOf({ skills: 2, fills: ['shell.header.end'] }), 'skill');
  assert.equal(itemSortOf({ skills: 1, pages: 1 }), 'feature');
  assert.equal(itemSortOf({ skills: 1, themes: 1 }), 'theme');
  assert.equal(itemSortOf({ skills: 1, fills: ['layout.app'] }), 'app-layout');
  assert.equal(itemSortOf({ skills: 0 }), 'headless');
  assert.equal(itemSortOf({ fills: ['layout.app'] }), 'app-layout');
  assert.equal(itemSortOf({ fills: ['layout.auth'] }), 'sign-in');
  for (const screen of [
    'sign-in',
    'sign-up',
    'forgot-password',
    'reset-password',
    'reset-link-sent',
    'verify-email',
    'two-factor',
  ])
    assert.equal(itemSortOf({ fills: [`screen.${screen}`] }), 'sign-in', screen);
  assert.equal(itemSortOf({ fills: ['layout.error'] }), 'error-pages');
  for (const screen of ['not-found', 'error', 'forbidden'])
    assert.equal(itemSortOf({ fills: [`screen.${screen}`] }), 'error-pages', screen);
  // A package that fills the app's frame and screens is a layout; an app is always a starter.
  assert.equal(
    itemSortOf({ fills: ['screen.not-found', 'screen.sign-in', 'layout.app'], pages: 3 }),
    'app-layout',
  );
  assert.equal(itemSortOf({ fills: ['screen.error', 'layout.auth'] }), 'sign-in');
  assert.equal(itemSortOf({ starter: true, fills: ['layout.app'], pages: 4 }), 'starter');
  assert.equal(itemSortOf({ fills: ['screen.sign-in-extra'] }), 'headless', 'whole names only');
});

test('picture file names: NN-<scene>-<size>[-dark].png, there and back', () => {
  assert.equal(
    pictureFileName({ index: 1, scene: 'overview', size: 'laptop', dark: false }),
    '01-overview-laptop.png',
  );
  assert.equal(
    pictureFileName({ index: 2, scene: 'overview', size: 'laptop', dark: true }),
    '02-overview-laptop-dark.png',
  );
  assert.equal(
    pictureFileName({ index: 12, scene: 'sign-up', size: 'phone', dark: false }, 'webp'),
    '12-sign-up-phone.webp',
  );
  let index = 0;
  for (const scene of ['overview', 'sign-up', 'step-2-of-3'])
    for (const id of shotIds) {
      const name = { index: ++index, scene, ...shotOf(id) };
      assert.deepEqual(parsePictureName(pictureFileName(name)), name);
      assert.deepEqual(
        parsePictureName(`marketplace/screenshots/${pictureFileName(name)}`),
        name,
        'the folder is ignored',
      );
    }
});

test('a name that is not standard is not read; -wide is a laptop picture', () => {
  assert.deepEqual(parsePictureName('01-sidebar-wide.png'), {
    index: 1,
    scene: 'sidebar',
    size: 'laptop',
    dark: false,
  });
  assert.deepEqual(parsePictureName('screenshots/03-sidebar-wide-dark.webp'), {
    index: 3,
    scene: 'sidebar',
    size: 'laptop',
    dark: true,
  });
  for (const file of [
    'overview-laptop.png', // no number
    '01-laptop.png', // no scene
    '01-overview.png', // no size
    '01-overview-desktop.png', // not a size word
    '01-Overview-laptop.png', // a scene is lowercase
    'cover.png',
  ])
    assert.equal(parsePictureName(file), undefined, file);
  // "dark" counts only as the last word; anywhere else it belongs to the scene's name.
  assert.deepEqual(parsePictureName('01-overview-dark-laptop.png'), {
    index: 1,
    scene: 'overview-dark',
    size: 'laptop',
    dark: false,
  });
  assert.match('step-2-of-3', sceneNamePattern);
  for (const name of ['', 'Overview', 'two words', '-overview', 'overview-', 'a--b'])
    assert.doesNotMatch(name, sceneNamePattern, name);
});

test('a picture is a standard size at scale 1 or 2, or it is none', () => {
  for (const size of pictureSizeNames) {
    const { width, height } = pictureSizes[size];
    assert.deepEqual(pictureShape({ width, height }), { size, scale: 1 });
    assert.deepEqual(pictureShape({ width: width * 2, height: height * 2 }), { size, scale: 2 });
    assert.equal(pictureShape({ width: width * 3, height: height * 3 }), undefined);
    assert.equal(pictureShape({ width, height: height + 1 }), undefined, 'the window, exactly');
    // A whole-page picture is taller than its window and as wide.
    assert.deepEqual(pictureShape({ width, height: height + 400 }, { fullPage: true }), {
      size,
      scale: 1,
    });
    assert.equal(pictureShape({ width, height: height - 1 }, { fullPage: true }), undefined);
  }
  assert.equal(pictureShape({ width: 1280, height: 800 }), undefined);
  assert.equal(pictureShape({ width: 900, height: 1440 }), undefined, 'not a turned laptop');
});
