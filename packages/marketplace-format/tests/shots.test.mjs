import assert from 'node:assert/strict';
import test from 'node:test';
import {
  itemSorts,
  parsePictureName,
  pictureLimits,
  pictureSizes,
  planShots,
  sceneSchema,
  shotIds,
  shotOf,
  shotStepSchema,
  shotTargetSchema,
  shotsFileSchema,
  shotsSkeleton,
  standardShots,
  themeSettingsPath,
  themeSteps,
} from '@bitakit/marketplace-format';

/** The scene list of the plan (section 4.3): a main scene, one with steps, the settings page. */
const example = {
  scenes: [
    { name: 'overview', path: '/price-badge', caption: 'A price in the chosen currency' },
    {
      name: 'discount',
      path: '/price-badge',
      steps: [
        { click: { role: 'button', name: 'Apply 10% discount' } },
        { waitFor: { text: 'Discounted by 10%.' } },
      ],
      shots: ['laptop-dark', 'phone'],
    },
    { name: 'settings', path: '/settings/price-badge', shots: ['laptop'] },
  ],
};
const messages = (result) => result.error.issues.map((issue) => issue.message).join('\n');
const scene = (extra) => ({ scenes: [{ name: 'overview', path: '/notes', ...extra }] });

test("the plan's example is a scene list; defaults are filled in", () => {
  const file = shotsFileSchema.parse(example);
  assert.equal(file.scenes.length, 3);
  assert.deepEqual(file.scenes[0], {
    name: 'overview',
    path: '/price-badge',
    caption: 'A price in the chosen currency',
    steps: [],
    fullPage: false,
    keepToasts: false,
  });
  assert.deepEqual(file.scenes[1].shots, ['laptop-dark', 'phone']);
  assert.deepEqual(shotsFileSchema.parse({}), { scenes: [] }, 'an empty list is a list');
  assert.ok(
    shotsFileSchema.safeParse({ $schema: './shots.schema.json', scenes: [] }).success,
    'an editor may name the schema',
  );
});

test('every step word with every way to name a target', () => {
  const steps = [
    { click: { role: 'button', name: 'Add', exact: true } },
    { click: { text: 'Add entry' } },
    { click: { label: 'Title' } },
    { click: { testId: 'add' } },
    { fill: { label: 'Title', value: 'Milk' } },
    { fill: { role: 'textbox', name: 'Title', value: '' } },
    { press: 'Enter' },
    { press: { label: 'Title', key: 'Enter' } },
    { waitFor: { text: 'Saved', exact: false } },
  ];
  for (const step of steps) assert.ok(shotStepSchema.safeParse(step).success, JSON.stringify(step));
  assert.ok(shotsFileSchema.safeParse(scene({ steps })).success);
  assert.ok(shotTargetSchema.safeParse({ role: 'link', name: 'Home' }).success);
});

test('a step names exactly one target', () => {
  const two = shotStepSchema.safeParse({ click: { role: 'button', text: 'Add' } });
  assert.equal(two.success, false);
  const none = shotStepSchema.safeParse({ click: {} });
  assert.equal(none.success, false);
  const file = shotsFileSchema.safeParse(
    scene({ steps: [{ click: { label: 'A', testId: 'a' } }] }),
  );
  assert.equal(file.success, false);
  assert.match(JSON.stringify(file.error.issues), /exactly one of/);
  // A name without a role names nothing.
  const name = shotTargetSchema.safeParse({ text: 'Add', name: 'Add' });
  assert.equal(name.success, false);
  assert.match(messages(name), /"name" belongs to a "role"/);
  assert.equal(shotStepSchema.safeParse({ fill: { label: 'Title' } }).success, false, 'no value');
  assert.equal(shotStepSchema.safeParse({ press: { label: 'Title' } }).success, false, 'no key');
  assert.equal(shotStepSchema.safeParse({ press: '' }).success, false);
});

test('an unknown step word or a misspelled field is an error, not an ignored wish', () => {
  for (const step of [
    { hover: { text: 'Menu' } },
    { click: { text: 'Add' }, waitFor: { text: 'Saved' } },
    { click: { selector: '.add' } },
    { wait: 500 },
  ])
    assert.equal(shotStepSchema.safeParse(step).success, false, JSON.stringify(step));
  assert.equal(shotsFileSchema.safeParse(scene({ viewport: 'phone' })).success, false);
  assert.equal(shotsFileSchema.safeParse({ scenes: [], sizes: ['phone'] }).success, false);
});

test('scene names, paths and shots follow the standard', () => {
  assert.equal(sceneSchema.safeParse({ name: 'Overview', path: '/notes' }).success, false);
  assert.equal(sceneSchema.safeParse({ name: 'two words', path: '/notes' }).success, false);
  for (const path of ['notes', '//evil.example', 'https://example.com/notes', ''])
    assert.equal(sceneSchema.safeParse({ name: 'overview', path }).success, false, path);
  assert.ok(sceneSchema.safeParse({ name: 'overview', path: '/' }).success);
  // A URL parser drops tabs and line breaks, so these would open another site: with the app at
  // http://localhost:3000, `/<tab>/evil.example/x` is http://evil.example/x.
  for (const path of [
    '/\t/evil.example/x',
    '/\n/evil.example/x',
    '/\r/evil.example/x',
    '/\t\\evil.example',
    '/notes\n',
    '/no\ttes',
    '/notes\u0000',
    '/notes\u007f',
  ]) {
    const refused = sceneSchema.safeParse({ name: 'overview', path });
    assert.equal(refused.success, false, JSON.stringify(path));
    assert.deepEqual(
      refused.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
      [
        [
          'path',
          'Use a path inside the app, without a tab, a line break or another control character.',
        ],
      ],
      JSON.stringify(path),
    );
  }
  // One refusal per path: a path that does not start with one "/" is told only that.
  assert.equal(
    messages(sceneSchema.safeParse({ name: 'overview', path: '//evil.example' })),
    'Use a path that starts with one "/".',
  );
  // A query, a fragment and what a URL encodes stay a page of the app.
  for (const path of [
    '/notes?tab=open',
    '/notes#list',
    '/notes/a b',
    '/go?to=http://other.example/',
  ])
    assert.ok(sceneSchema.safeParse({ name: 'overview', path }).success, path);
  assert.equal(shotsFileSchema.safeParse(scene({ shots: ['desktop'] })).success, false);
  assert.equal(shotsFileSchema.safeParse(scene({ shots: [] })).success, false, 'leave it out');
  assert.ok(shotsFileSchema.safeParse(scene({ shots: [...shotIds] })).success);
});

test('a scene name is listed once', () => {
  const result = shotsFileSchema.safeParse({
    scenes: [
      { name: 'overview', path: '/notes' },
      { name: 'settings', path: '/settings/notes' },
      { name: 'overview', path: '/notes/archive' },
    ],
  });
  assert.equal(result.success, false);
  assert.deepEqual(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
    [['scenes.2.name', 'Scene "overview" is listed twice.']],
  );
});

test('planning numbers the pictures over every scene and names the files', () => {
  const { shots, problems } = planShots(shotsFileSchema.parse(example), { sort: 'feature' });
  assert.deepEqual(problems, []);
  assert.deepEqual(
    shots.map((shot) => shot.file),
    [
      'screenshots/01-overview-laptop.png',
      'screenshots/02-overview-laptop-dark.png',
      'screenshots/03-overview-tablet.png',
      'screenshots/04-overview-phone.png',
      'screenshots/05-discount-laptop-dark.png',
      'screenshots/06-discount-phone.png',
      'screenshots/07-settings-laptop.png',
    ],
  );
  assert.deepEqual(
    shots.map((shot) => shot.index),
    [1, 2, 3, 4, 5, 6, 7],
  );
  const [first, , , phone, discount] = shots;
  assert.deepEqual(first, {
    index: 1,
    file: 'screenshots/01-overview-laptop.png',
    id: 'laptop',
    scene: 'overview',
    path: '/price-badge',
    caption: 'A price in the chosen currency',
    steps: [],
    size: 'laptop',
    dark: false,
    viewport: { width: 1440, height: 900 },
    scale: 2,
    fullPage: false,
    keepToasts: false,
  });
  assert.deepEqual(phone.viewport, { width: 390, height: 844 });
  assert.equal(discount.dark, true);
  assert.equal(discount.steps.length, 2);
  assert.equal('caption' in discount, false, 'a scene without a caption has none');
  // Every planned file is a standard name that says the same as the plan.
  for (const shot of shots)
    assert.deepEqual(parsePictureName(shot.file), {
      index: shot.index,
      scene: shot.scene,
      size: shot.size,
      dark: shot.dark,
    });
});

test('a scene without shots gets the set of its position for the sort', () => {
  const file = shotsFileSchema.parse({
    scenes: [
      { name: 'one', path: '/one' },
      { name: 'two', path: '/two' },
      { name: 'three', path: '/three' },
    ],
  });
  for (const sort of itemSorts) {
    const { shots } = planShots(file, { sort });
    assert.deepEqual(
      shots.map((shot) => `${shot.scene}:${shot.id}`),
      ['one', 'two', 'three'].flatMap((name, position) =>
        standardShots(sort, position).map((id) => `${name}:${id}`),
      ),
      sort,
    );
  }
  const errors = planShots(file, { sort: 'error-pages' }).shots;
  assert.deepEqual(
    errors.map((shot) => shot.file),
    [
      'screenshots/01-one-laptop.png',
      'screenshots/02-two-laptop-dark.png',
      'screenshots/03-three-phone.png',
    ],
  );
});

test('the scale: 2 by default, 1 on request, large always 1; a shot asked twice is taken once', () => {
  const file = shotsFileSchema.parse(
    scene({ shots: ['laptop', 'large', 'large-dark', 'laptop', 'phone'], fullPage: true }),
  );
  const standard = planShots(file, { sort: 'feature' }).shots;
  assert.deepEqual(
    standard.map((shot) => [shot.id, shot.scale]),
    [
      ['laptop', 2],
      ['large', 1],
      ['large-dark', 1],
      ['phone', 2],
    ],
  );
  assert.ok(standard.every((shot) => shot.fullPage));
  for (const shot of standard) {
    const { width, height } = pictureSizes[shotOf(shot.id).size];
    assert.deepEqual(shot.viewport, { width, height });
  }
  assert.deepEqual(
    planShots(file, { sort: 'feature', scale: 1 }).shots.map((shot) => shot.scale),
    [1, 1, 1, 1],
  );
  assert.deepEqual(
    planShots(file, { sort: 'feature', scale: 2 }).shots.map((shot) => shot.scale),
    [2, 1, 1, 2],
  );
});

test('more pictures than a page shows is a problem, and the plan still lists them', () => {
  const scenes = (count) =>
    shotsFileSchema.parse({
      scenes: Array.from({ length: count }, (_, index) => ({
        name: `scene-${index + 1}`,
        path: '/notes',
        shots: ['laptop', 'phone'],
      })),
    });
  const atLimit = planShots(scenes(pictureLimits.count / 2), { sort: 'feature' });
  assert.equal(atLimit.shots.length, pictureLimits.count);
  assert.deepEqual(atLimit.problems, []);
  const over = planShots(scenes(pictureLimits.count / 2 + 1), { sort: 'feature' });
  assert.equal(over.shots.length, pictureLimits.count + 2);
  assert.equal(over.problems.length, 1);
  assert.match(over.problems[0], /ask for 12 pictures; a page shows at most 10/);
  assert.deepEqual(planShots(shotsFileSchema.parse({}), { sort: 'headless' }), {
    shots: [],
    problems: [],
  });
});

test('the first scene list of a package: its main page, and its settings page when it has one', () => {
  assert.deepEqual(shotsSkeleton({ pluginId: 'notes', pages: ['/notes', '/notes/archive'] }), {
    scenes: [{ name: 'overview', path: '/notes' }],
  });
  const withSettings = shotsSkeleton({ pluginId: 'notes', pages: ['/notes'], settings: true });
  assert.deepEqual(withSettings, {
    scenes: [
      { name: 'overview', path: '/notes' },
      { name: 'settings', path: '/settings/notes', shots: ['laptop'] },
    ],
  });
  assert.deepEqual(shotsSkeleton({ pluginId: 'mailer' }), { scenes: [] }, 'no screen, no scene');
  assert.deepEqual(shotsSkeleton({ pluginId: 'theme', settings: true }), {
    scenes: [{ name: 'settings', path: '/settings/theme', shots: ['laptop'] }],
  });
  // The settings page's own URL segment (`defineSettings({ ... }, { path })`) names its scene.
  assert.deepEqual(
    shotsSkeleton({
      pluginId: 'notes',
      pages: ['/notes'],
      settings: true,
      settingsPath: 'writing',
    }),
    {
      scenes: [
        { name: 'overview', path: '/notes' },
        { name: 'settings', path: '/settings/writing', shots: ['laptop'] },
      ],
    },
  );
  assert.deepEqual(
    shotsSkeleton({ pluginId: 'notes', settingsPath: 'writing' }),
    { scenes: [] },
    'a segment without a settings page is no scene',
  );
  // A page with a dynamic segment is a pattern, not an address: the first real page is the main
  // one, and a package with only such pages gets no overview scene.
  assert.deepEqual(shotsSkeleton({ pluginId: 'notes', pages: ['/notes/[id]', '/notes/list'] }), {
    scenes: [{ name: 'overview', path: '/notes/list' }],
  });
  assert.deepEqual(
    shotsSkeleton({
      pluginId: 'notes',
      pages: ['/notes/[id]', '/notes/[...rest]'],
      settings: true,
    }),
    { scenes: [{ name: 'settings', path: '/settings/notes', shots: ['laptop'] }] },
  );
  // Every skeleton is a valid scene list.
  assert.ok(shotsFileSchema.safeParse(withSettings).success);
  const plan = planShots(shotsFileSchema.parse(withSettings), { sort: 'feature' });
  assert.equal(plan.shots.length, 5);
});

test('a theme package photographs each theme chosen under Settings → Themes', () => {
  const themes = [
    { id: 'ocean', name: 'Ocean' },
    { id: 'reef', name: 'Reef' },
  ];
  const skeleton = shotsSkeleton({ pluginId: 'ocean-theme', themes });
  assert.equal(themeSettingsPath, '/settings/theme');
  assert.deepEqual(skeleton, {
    scenes: [
      {
        name: 'theme',
        path: '/settings/theme',
        caption: 'The Ocean theme, chosen under Settings → Themes',
        steps: themeSteps('Ocean'),
      },
      {
        name: 'theme-2',
        path: '/settings/theme',
        caption: 'The Reef theme, chosen under Settings → Themes',
        steps: themeSteps('Reef'),
      },
    ],
  });
  // Open the menu, click the theme by its exact text ("Ocean" is also part of "Ocean Blue"),
  // then wait until the menu button shows it; every step is one the scene list accepts.
  assert.deepEqual(themeSteps('Ocean'), [
    { click: { role: 'button', name: 'App default' } },
    { click: { text: 'Ocean', exact: true } },
    { waitFor: { role: 'button', name: 'Ocean' } },
  ]);
  for (const step of themeSteps('Ocean')) shotStepSchema.parse(step);
  // The first theme gets the theme set (laptop and phone, light and dark), a further one a laptop.
  const plan = planShots(shotsFileSchema.parse(skeleton), { sort: 'theme' });
  assert.deepEqual(plan.problems, []);
  assert.equal(plan.shots.length, standardShots('theme', 0).length + 1);
  // Never more scenes than the page has pictures for.
  const many = shotsSkeleton({
    pluginId: 'palettes',
    themes: Array.from({ length: 20 }, (_, index) => ({ id: `t${index}`, name: `T${index}` })),
  });
  assert.equal(many.scenes.length, pictureLimits.count - standardShots('theme', 0).length + 1);
  const full = planShots(shotsFileSchema.parse(many), { sort: 'theme' });
  assert.deepEqual(full.problems, []);
  assert.equal(full.shots.length, pictureLimits.count);
});
