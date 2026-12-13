import assert from 'node:assert/strict';
import test from 'node:test';
import {
  configurationTable,
  fillGeneratedBlocks,
  generatedBlocks,
  packageProvides,
  providesSchema,
  reservedSkillNames,
  skillFrontmatterSchema,
  skillLimits,
  skillNameSchema,
  whatYouGetTable,
} from '@bitakit/marketplace-format';

/** A build record with one of everything. */
const full = {
  version: 1,
  pluginId: 'price-badge',
  pages: [{ path: '/price-badge' }, { path: '/price-badge/history' }],
  settingsPage: true,
  actions: [
    { id: 'price-badge.discount', title: 'Apply 10% discount' },
    { id: 'price-badge.reset' },
  ],
  services: [{ id: 'price-badge.price' }],
  settings: [
    { key: 'price-badge.currency', default: '"EUR"', scope: 'user', control: 'select' },
    { key: 'price-badge.rounding', scope: 'organization' },
  ],
  configs: [{ id: 'price-badge.rates' }],
  slots: {
    defines: [{ id: 'price-badge.footer', accepts: 'component', policy: 'list' }],
    fills: [
      { slot: 'shell.header.end' },
      { slot: 'layout.app', key: 'rail' },
      { slot: 'layout.app' },
    ],
  },
  events: [{ id: 'price-badge.changed' }],
  operations: [
    { id: 'price-badge.rates', access: 'public', exposed: true },
    { id: 'price-badge.save', access: { permission: { prices: ['update', 'delete'] } } },
    { id: 'price-badge.sync' },
  ],
  themes: [{ id: 'receipt', name: 'Receipt paper' }],
  skills: [{ name: 'price-badge-pricing', description: 'Use when changing how prices are shown.' }],
  unresolved: [],
};
const record = providesSchema.parse(full);
const minimal = providesSchema.parse({ version: 1, pluginId: 'mailer' });

test('a build record is read with defaults; fields of a newer build are ignored', () => {
  assert.deepEqual(minimal, {
    version: 1,
    pluginId: 'mailer',
    pages: [],
    settingsPage: false,
    actions: [],
    services: [],
    settings: [],
    configs: [],
    slots: { defines: [], fills: [] },
    events: [],
    operations: [],
    themes: [],
    skills: [],
    unresolved: [],
  });
  const newer = providesSchema.safeParse({
    ...full,
    interceptors: [{ id: 'price-badge.audit' }],
    actions: [{ id: 'price-badge.reset', icon: 'Refresh' }],
  });
  assert.ok(newer.success, 'lenient on purpose');
  assert.deepEqual(packageProvides(full), { provides: record });
});

test('what is not a record is refused with one sentence', () => {
  for (const bad of [
    null,
    'text',
    [],
    {},
    { version: 2, pluginId: 'notes' },
    { version: 1 },
    { version: 1, pluginId: '' },
    { version: 1, pluginId: 'notes', pages: [{ path: '' }] },
    { version: 1, pluginId: 'notes', operations: [{ id: 'notes.save', access: 'admin' }] },
    { version: 1, pluginId: 'notes', themes: [{ id: 'ocean' }] },
    { version: 1, pluginId: 'notes', themes: [{ id: 'ocean', name: '' }] },
    { version: 1, pluginId: 'notes', skills: [{ name: 'Notes', description: 'Use it.' }] },
    { version: 1, pluginId: 'notes', skills: [{ name: 'notes', description: '' }] },
  ]) {
    assert.equal(providesSchema.safeParse(bad).success, false, JSON.stringify(bad));
    assert.deepEqual(packageProvides(bad), {
      error: 'dist/plugin.provides.json is not a provides record.',
    });
  }
});

test('"What you get": one row per kind of thing, only the kinds the package has', () => {
  assert.equal(
    whatYouGetTable(record),
    [
      '| What | Details |',
      '| --- | --- |',
      '| Pages | `/price-badge`, `/price-badge/history`, `/settings/price-badge` |',
      '| Actions | `price-badge.discount` (Apply 10% discount), `price-badge.reset` |',
      '| Settings | `price-badge.currency`, `price-badge.rounding` |',
      '| Services | `price-badge.price` |',
      '| Slots it offers | `price-badge.footer` |',
      '| Slots it fills | `shell.header.end`, `layout.app` |',
      '| Events | `price-badge.changed` |',
      '| Themes | Receipt paper (`receipt`) |',
      '| Agent skills | `price-badge-pricing` — Use when changing how prices are shown. |',
      '| Server operations | `price-badge.rates` (public), `price-badge.save` (prices: update, delete), `price-badge.sync` |',
    ].join('\n'),
  );
  assert.equal(whatYouGetTable(minimal), undefined, 'an empty record has no table');
  assert.equal(
    whatYouGetTable(providesSchema.parse({ version: 1, pluginId: 'theme', settingsPage: true })),
    ['| What | Details |', '| --- | --- |', '| Pages | `/settings/theme` |'].join('\n'),
  );
});

test('the settings page is named by its own URL segment when the package sets one', () => {
  // `defineSettings({ ... }, { path: 'prices' })`: Core serves the page at /settings/prices.
  const moved = providesSchema.parse({ ...full, settingsPath: 'prices' });
  assert.equal(moved.settingsPath, 'prices');
  assert.match(
    whatYouGetTable(moved),
    /^\| Pages \| `\/price-badge`, `\/price-badge\/history`, `\/settings\/prices` \|$/m,
  );
  assert.doesNotMatch(whatYouGetTable(moved), /\/settings\/price-badge/);
  // Unset, the field is absent (not an empty string) and the plugin ID names the page.
  assert.equal('settingsPath' in record, false);
  assert.equal(providesSchema.safeParse({ ...full, settingsPath: '' }).success, false);
  // A segment without a settings page names nothing.
  const none = providesSchema.parse({ version: 1, pluginId: 'theme', settingsPath: 'look' });
  assert.equal(whatYouGetTable(none), undefined);
});

test('"Configuration": every setting with its default and scope', () => {
  assert.equal(
    configurationTable(record),
    [
      '| Setting | Default | Scope |',
      '| --- | --- | --- |',
      '| `price-badge.currency` | `"EUR"` | user |',
      '| `price-badge.rounding` |  | organization |',
    ].join('\n'),
  );
  assert.equal(configurationTable(minimal), undefined);
});

test('table cells cannot break the table', () => {
  const tricky = providesSchema.parse({
    version: 1,
    pluginId: 'notes',
    actions: [{ id: 'notes.add', title: 'Add | or\nremove `now`' }],
    settings: [
      { key: 'notes.separator', default: '"|"' },
      { key: 'notes.tick', default: '"`"' },
    ],
  });
  const lines = whatYouGetTable(tricky).split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], '| Actions | `notes.add` (Add \\| or remove `now`) |');
  assert.match(configurationTable(tricky), /\| `notes\.separator` \| `"\\\|"` \|/);
  assert.match(configurationTable(tricky), /\| `notes\.tick` \| `"'"` \|/);
});

const page = [
  '# Price badge',
  '',
  'Written by hand, above.',
  '',
  '## What you get',
  '',
  generatedBlocks.provides.begin,
  generatedBlocks.provides.end,
  '',
  'Written by hand, between.',
  '',
  '## Configuration',
  '',
  generatedBlocks.configuration.begin,
  'An old table.',
  generatedBlocks.configuration.end,
  '',
  'Written by hand, below.',
  '',
].join('\n');

test('the markers are the ones the outline and the guide name', () => {
  assert.deepEqual(generatedBlocks, {
    provides: {
      begin: '<!-- BEGIN:bitakit-provides -->',
      end: '<!-- END:bitakit-provides -->',
    },
    configuration: {
      begin: '<!-- BEGIN:bitakit-configuration -->',
      end: '<!-- END:bitakit-configuration -->',
    },
  });
});

test('filling replaces what is between the markers and nothing else', () => {
  const { text, changed } = fillGeneratedBlocks(page, record);
  assert.equal(changed, true);
  const { provides, configuration } = generatedBlocks;
  assert.ok(
    text.includes(`${provides.begin}\n\n${whatYouGetTable(record)}\n\n${provides.end}`),
    'blank lines around the table, so it is a block of its own',
  );
  assert.ok(
    text.includes(
      `${configuration.begin}\n\n${configurationTable(record)}\n\n${configuration.end}`,
    ),
  );
  assert.doesNotMatch(text, /An old table\./);
  // Everything outside the markers is byte for byte what was written.
  const outside = (value) =>
    value
      .replace(/<!-- BEGIN:bitakit-provides -->[\s\S]*?<!-- END:bitakit-provides -->/, '<provides>')
      .replace(
        /<!-- BEGIN:bitakit-configuration -->[\s\S]*?<!-- END:bitakit-configuration -->/,
        '<configuration>',
      );
  assert.equal(outside(text), outside(page));
  for (const line of [
    'Written by hand, above.',
    'Written by hand, between.',
    'Written by hand, below.',
  ])
    assert.ok(text.includes(line), line);
});

test('filling twice changes nothing the second time', () => {
  const once = fillGeneratedBlocks(page, record);
  const twice = fillGeneratedBlocks(once.text, record);
  assert.equal(twice.changed, false);
  assert.equal(twice.text, once.text);
  // A record that changes, changes only its table.
  const later = providesSchema.parse({ ...full, events: [] });
  const updated = fillGeneratedBlocks(once.text, later);
  assert.equal(updated.changed, true);
  assert.doesNotMatch(updated.text, /\| Events \|/);
  assert.ok(updated.text.includes(configurationTable(record)));
});

test('an empty record empties the blocks; a text without markers is left alone', () => {
  const filled = fillGeneratedBlocks(page, record).text;
  const emptied = fillGeneratedBlocks(filled, minimal);
  const { provides, configuration } = generatedBlocks;
  assert.ok(emptied.text.includes(`${provides.begin}\n${provides.end}`));
  assert.ok(emptied.text.includes(`${configuration.begin}\n${configuration.end}`));
  assert.equal(fillGeneratedBlocks(emptied.text, minimal).changed, false);

  const plain = '# Notes\n\n## What you get\n\nA list.\n';
  assert.deepEqual(fillGeneratedBlocks(plain, record), { text: plain, changed: false });
  // One pair of markers: only that block is filled. A begin without its end is no block.
  const half = `## Configuration\n\n${configuration.begin}\n${configuration.end}\n\n${provides.begin}\nno end\n`;
  const result = fillGeneratedBlocks(half, record);
  assert.ok(result.text.includes(configurationTable(record)));
  assert.ok(result.text.endsWith(`${provides.begin}\nno end\n`));
  assert.equal(result.text.includes(whatYouGetTable(record)), false);
});

test('a doubled or stray marker leaves the block alone: author text is never removed', () => {
  const { provides, configuration } = generatedBlocks;
  const cases = {
    // A second BEGIN: the sentence between the two is the author's.
    'doubled begin': [
      '## What you get',
      '',
      provides.begin,
      'Author wrote here by mistake.',
      provides.begin,
      provides.end,
      '',
    ],
    // The block's END was removed; the END of a pasted second copy follows a whole section.
    'stray end': [
      '## What you get',
      '',
      provides.begin,
      '',
      '## How to use it',
      '',
      'Open the page and add a price.',
      '',
      provides.begin,
      provides.end,
      '',
    ],
    'doubled end': ['## What you get', '', provides.begin, provides.end, 'Mine.', provides.end, ''],
    'end before begin, then a pair': [provides.end, 'Mine.', provides.begin, provides.end, ''],
    'end before begin': [provides.end, 'Mine.', provides.begin, ''],
  };
  for (const [name, lines] of Object.entries(cases)) {
    const text = lines.join('\n');
    assert.deepEqual(fillGeneratedBlocks(text, record), { text, changed: false }, name);
  }
  // The other block of the same text is still filled: each block is judged by its own markers.
  const mixed = [
    provides.begin,
    'Author wrote here by mistake.',
    provides.begin,
    provides.end,
    '',
    configuration.begin,
    configuration.end,
    '',
  ].join('\n');
  const result = fillGeneratedBlocks(mixed, record);
  assert.equal(result.changed, true);
  assert.ok(result.text.includes(configurationTable(record)));
  assert.ok(
    result.text.startsWith(
      `${provides.begin}\nAuthor wrote here by mistake.\n${provides.begin}\n${provides.end}\n`,
    ),
  );
  assert.equal(result.text.includes(whatYouGetTable(record)), false);
});

test('an agent skill is named as the Agent Skills format spells it and says when to use it', () => {
  for (const name of ['acme-billing', 'notes', 'v2-export', 'a'.repeat(skillLimits.name)])
    assert.equal(skillNameSchema.safeParse(name).success, true, name);
  for (const name of [
    '',
    'Acme',
    'acme_billing',
    '-acme',
    'acme-',
    'acme--billing',
    'a'.repeat(skillLimits.name + 1),
  ])
    assert.equal(skillNameSchema.safeParse(name).success, false, name);
  // Other fields of the format pass through; the description is trimmed and required.
  assert.deepEqual(
    skillFrontmatterSchema.parse({
      name: 'acme-billing',
      description: ' Use when changing invoices. ',
      license: 'MIT',
    }),
    { name: 'acme-billing', description: 'Use when changing invoices.', license: 'MIT' },
  );
  assert.equal(skillFrontmatterSchema.safeParse({ name: 'acme-billing' }).success, false);
  assert.equal(
    skillFrontmatterSchema.safeParse({
      name: 'acme-billing',
      description: 'x'.repeat(skillLimits.description + 1),
    }).success,
    false,
  );
  // BitaKit's own skills keep their names.
  assert.deepEqual(reservedSkillNames, ['bitakit-app-development', 'bitakit-plugin-publishing']);
});

test('extensions travel as data, without provider template code, for arbitrary future kinds', async () => {
  const { packageContains } = await import('@bitakit/marketplace-format');
  const generator = { command: 'score', description: 'Compose music' };
  const extension = {
    kind: 'music.scores',
    provider: 'music',
    runtime: 'both',
    files: 1,
    generator,
  };
  assert.deepEqual(
    packageContains(
      { version: 1 },
      {
        version: 1,
        pluginId: 'music',
        extensions: [{ ...extension, generator: { ...generator, source: 'private' } }],
      },
    ),
    { contains: [], extensions: [extension] },
  );
});
