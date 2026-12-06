import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describeBitaKit } from '@bitakit/discovery';
import { describeSlots } from '../src/slots.mjs';
import {
  candidateName,
  chooseCandidate,
  describeShell,
  formatShell,
  plannedParts,
  resolveCandidate,
  withChoice,
} from '../src/shell.mjs';
import { bitakit, project } from './helpers.mjs';

const layout = 'export default ({ children }) => children;\n';
/** An app with two candidates for the frame: its own variant and a plugin's. */
const frames = (config = 'export default {};\n') => ({
  'package.json': { name: 'frames-app' },
  'bitakit.config.ts': config,
  'src/layouts/app/wide.tsx': layout,
  'src/plugins/kiosk/ui/layouts/app.tsx': layout,
});

test('withChoice sets, replaces and removes a choice and leaves the rest of the file as written', () => {
  assert.equal(
    withChoice('export default {};\n', 'layout.app', 'kiosk:default'),
    "export default { choose: { 'layout.app': 'kiosk:default' } };\n",
  );
  assert.equal(
    withChoice(
      "import { defineBitaKit } from '@bitakit/discovery';\nexport default defineBitaKit({ framework: 'next' });\n",
      'layout.app',
      'app:wide',
    ),
    "import { defineBitaKit } from '@bitakit/discovery';\nexport default defineBitaKit({ choose: { 'layout.app': 'app:wide' }, framework: 'next' });\n",
  );
  // An object over several lines gets the entry on a line of its own, with the same indent.
  assert.equal(
    withChoice("export default {\n  framework: 'next',\n};\n", 'layout.app', 'app:wide'),
    "export default {\n  choose: { 'layout.app': 'app:wide' },\n  framework: 'next',\n};\n",
  );
  const chosen = "export default { choose: { 'layout.auth': 'split' }, framework: 'next' };\n";
  const both = withChoice(chosen, 'layout.app', 'app:wide');
  assert.equal(
    both,
    "export default { choose: { 'layout.app': 'app:wide', 'layout.auth': 'split' }, framework: 'next' };\n",
  );
  assert.equal(
    withChoice(both, 'layout.app', 'kiosk:default'),
    "export default { choose: { 'layout.app': 'kiosk:default', 'layout.auth': 'split' }, framework: 'next' };\n",
  );
  // Removing one of two keeps the other; removing the last one removes `choose`.
  assert.equal(withChoice(both, 'layout.app', undefined), chosen);
  assert.equal(
    withChoice(chosen, 'layout.auth', undefined),
    "export default { framework: 'next' };\n",
  );
  assert.equal(
    withChoice("export default { choose: { 'layout.app': 'a' } };\n", 'layout.app', undefined),
    'export default {};\n',
  );
  assert.equal(withChoice(chosen, 'layout.app', undefined), chosen, 'nothing to remove');
  // Not editable: the caller prints the line to add by hand.
  assert.equal(withChoice('export default config;\n', 'layout.app', 'a'), undefined);
  assert.equal(
    withChoice('const picks = {};\nexport default { choose: picks };\n', 'layout.app', 'a'),
    undefined,
  );
});

test('the shell: candidates, what renders, and choosing one in bitakit.config.ts', async (t) => {
  const root = await project(frames(), t);
  const read = async () =>
    describeShell(await describeSlots(await describeBitaKit(root)), 'layout.app');
  const before = await read();
  assert.deepEqual(before.candidates, ['app:wide', 'kiosk:default']);
  assert.equal(before.renders, 'app:wide', "the app's own file wins while nothing is chosen");
  assert.equal(before.choice, null);
  assert.match(formatShell(before).join('\n'), /candidates {2}app:wide, kiosk:default/);

  assert.equal(resolveCandidate(before.candidates, 'kiosk'), 'kiosk:default');
  assert.equal(resolveCandidate(before.candidates, 'wide'), 'app:wide');
  assert.equal(resolveCandidate(before.candidates, 'app:wide'), 'app:wide');
  assert.throws(
    () => resolveCandidate(before.candidates, 'nope'),
    /No candidate "nope"\. Candidates: app:wide, kiosk:default\./,
  );
  assert.throws(() => resolveCandidate(['a:x', 'b:x'], 'x'), /fits several candidates: a:x, b:x/);
  // A package's name means its plugin, even where the app has a variant of the same name.
  assert.throws(() => resolveCandidate(['app:rail', 'rail:default'], 'rail'), /fits several/);
  assert.equal(
    resolveCandidate(['app:rail', 'rail:default'], 'rail', { plugin: true }),
    'rail:default',
  );
  assert.equal(
    resolveCandidate(['app:rail', 'rail:compact', 'rail:default'], 'rail', { plugin: true }),
    'rail:default',
  );

  assert.deepEqual(await chooseCandidate(root, 'layout.app', 'kiosk:default'), {
    file: path.join(root, 'bitakit.config.ts'),
    changed: true,
  });
  const after = await read();
  assert.equal(after.renders, 'kiosk:default');
  assert.equal(after.choice, 'kiosk:default');
  assert.equal((await chooseCandidate(root, 'layout.app', 'kiosk:default')).changed, false);

  assert.equal((await chooseCandidate(root, 'layout.app', undefined)).changed, true);
  assert.equal(
    await readFile(path.join(root, 'bitakit.config.ts'), 'utf8'),
    'export default {};\n',
  );
  assert.equal((await read()).renders, 'app:wide');

  const none = describeShell(await describeSlots(await describeBitaKit(root)), 'layout.missing');
  assert.equal(none.exists, false);
  assert.match(formatShell(none).join('\n'), /No "layout\.missing" part exists/);
});

test('CLI: shell lists, use writes the choice, reset removes it, an unknown name fails with the candidates', async (t) => {
  const root = await project(frames(), t);
  const listed = await bitakit(root, 'shell');
  assert.equal(listed.code, 0, listed.stderr);
  assert.match(
    listed.stdout,
    /layout\.app\n {2}renders {5}app:wide\n {2}candidates {2}app:wide, kiosk:default/,
  );
  const json = JSON.parse((await bitakit(root, 'shell', '--json')).stdout);
  assert.deepEqual(json.candidates, ['app:wide', 'kiosk:default']);

  const used = await bitakit(root, 'shell', 'use', 'kiosk');
  assert.equal(used.code, 0, used.stderr);
  assert.match(used.stdout, /layout\.app now uses kiosk:default \(bitakit\.config\.ts\)/);
  assert.equal(
    await readFile(path.join(root, 'bitakit.config.ts'), 'utf8'),
    "export default { choose: { 'layout.app': 'kiosk:default' } };\n",
  );
  assert.match((await bitakit(root, 'shell')).stdout, /renders {5}kiosk:default/);

  const unknown = await bitakit(root, 'shell', 'use', 'nope');
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /No candidate "nope"\. Candidates: app:wide, kiosk:default\./);

  const reset = await bitakit(root, 'shell', 'reset');
  assert.equal(reset.code, 0, reset.stderr);
  assert.match(reset.stdout, /layout\.app has no choice any more/);
  assert.equal(
    await readFile(path.join(root, 'bitakit.config.ts'), 'utf8'),
    'export default {};\n',
  );
});

/** An app with an installed shell package; its build sidecar lists the frames it offers. */
const packaged = (extra = {}) => ({
  'package.json': { name: 'packaged-frames', dependencies: { '@acme/bitakit-rail': '1.0.0' } },
  'bitakit.config.ts': 'export default {};\n',
  'node_modules/@acme/bitakit-rail/package.json': {
    name: '@acme/bitakit-rail',
    version: '1.0.0',
    bitakit: { plugin: './plugin', id: 'rail' },
  },
  'node_modules/@acme/bitakit-rail/plugin.js': 'export default () => ({ id: "rail" });\n',
  'node_modules/@acme/bitakit-rail/plugin.slots.json': {
    version: 1,
    pluginId: 'rail',
    definitions: [],
    unresolved: [],
    contributions: [
      { slot: 'layout.app', key: 'compact', file: 'ui/layouts/app/compact.tsx' },
      { slot: 'layout.app', key: 'default', file: 'ui/layouts/app.tsx' },
      { slot: 'layout.auth', key: 'split', file: 'ui/layouts/auth/split.tsx' },
    ],
  },
  ...extra,
});

test("an installed package's frames are candidates: the only one renders, several need a choice, the app's file wins", async (t) => {
  const root = await project(packaged(), t);
  const read = async (part) =>
    describeShell(await describeSlots(await describeBitaKit(root)), part);
  const auth = await read('layout.auth');
  assert.deepEqual(auth.candidates, ['rail:split']);
  assert.equal(auth.renders, 'rail:split', 'the only candidate renders without a choice');

  const frame = await read('layout.app');
  assert.deepEqual(frame.candidates, ['rail:compact', 'rail:default']);
  assert.equal(frame.renders, null);
  assert.equal(frame.reason, 'ambiguous');

  const used = await bitakit(root, 'shell', 'use', 'compact');
  assert.equal(used.code, 0, used.stderr);
  assert.match(used.stdout, /layout\.app now uses rail:compact/);
  assert.equal((await read('layout.app')).renders, 'rail:compact');
  assert.equal((await bitakit(root, 'shell', 'reset')).code, 0);

  const own = await project(packaged({ 'src/layouts/app.tsx': layout }), t);
  const mixed = describeShell(await describeSlots(await describeBitaKit(own)), 'layout.app');
  assert.deepEqual(mixed.candidates, ['app:default', 'rail:compact', 'rail:default']);
  assert.equal(mixed.renders, 'app:default');
});

test('shell use takes a package name, and --all chooses a set in every part it fills', async (t) => {
  const root = await project(
    packaged({
      'node_modules/@acme/bitakit-rail/plugin.slots.json': {
        version: 1,
        pluginId: 'rail',
        definitions: [],
        unresolved: [],
        contributions: [
          { slot: 'layout.app', key: 'compact', file: 'ui/layouts/app/compact.tsx' },
          { slot: 'layout.app', key: 'default', file: 'ui/layouts/app.tsx' },
          { slot: 'layout.auth', key: 'split', file: 'ui/layouts/auth/split.tsx' },
          { slot: 'layout.error', key: 'fancy', file: 'ui/layouts/error/fancy.tsx' },
          { slot: 'layout.error', key: 'plain', file: 'ui/layouts/error/plain.tsx' },
          { slot: 'screen.not-found', file: 'ui/slots/screen.not-found.tsx' },
        ],
      },
      // The part's owner: a package that declares the screen as a single slot.
      'node_modules/@acme/frame/package.json': {
        name: '@acme/frame',
        version: '1.0.0',
        bitakit: { plugin: './plugin', id: 'frame' },
      },
      'node_modules/@acme/frame/plugin.js': 'export default () => ({ id: "frame" });\n',
      'node_modules/@acme/frame/plugin.slots.json': {
        version: 1,
        pluginId: 'frame',
        definitions: [
          {
            id: 'screen.not-found',
            plugin: 'frame',
            file: 'slots.ts',
            accepts: 'component',
            policy: 'single',
          },
        ],
        unresolved: [],
      },
      'package.json': {
        name: 'packaged-frames',
        dependencies: { '@acme/bitakit-rail': '1.0.0', '@acme/frame': '1.0.0' },
      },
    }),
    t,
  );
  const description = await describeBitaKit(root);
  assert.equal(candidateName(description, '@acme/bitakit-rail'), 'rail');
  assert.equal(candidateName(description, '@acme/bitakit-rail:compact'), 'rail:compact');
  assert.equal(candidateName(description, '@Acme/Bitakit-Rail'), 'rail', 'npm names ignore case');
  assert.equal(candidateName(description, 'rail:compact'), 'rail:compact');
  assert.equal(candidateName(description, '@acme/unknown'), '@acme/unknown');

  const slots = await describeSlots(description);
  // A plugin's name means its variant `default` where it offers several; without one it is open.
  assert.deepEqual(plannedParts(slots, 'rail'), [
    { part: 'layout.app', candidate: 'rail:default', others: ['rail:compact'] },
    { part: 'layout.auth', candidate: 'rail:split' },
    { part: 'layout.error', candidates: ['rail:fancy', 'rail:plain'] },
    { part: 'screen.not-found', candidate: 'rail' },
  ]);
  // A named variant decides in the parts that have it, `default` in the others.
  assert.deepEqual(
    plannedParts(slots, 'rail:compact').find((entry) => entry.part === 'layout.app'),
    { part: 'layout.app', candidate: 'rail:compact', others: ['rail:default'] },
  );
  assert.deepEqual(
    plannedParts(slots, 'rail:fancy').map((entry) => entry.candidate ?? null),
    ['rail:default', 'rail:split', 'rail:fancy', 'rail'],
  );
  assert.deepEqual(plannedParts(slots, 'nobody'), []);
  assert.equal(resolveCandidate(['rail:compact', 'rail:default'], 'rail'), 'rail:default');
  assert.throws(
    () => resolveCandidate(['rail:fancy', 'rail:plain'], 'rail'),
    /"rail" fits several candidates: rail:fancy, rail:plain\. Name one exactly\./,
  );
  // A variant called like a plugin stays undecided: the name could mean either.
  assert.throws(
    () => resolveCandidate(['rail:default', 'rail:compact', 'wide:rail'], 'rail'),
    /"rail" fits several candidates/,
  );

  // One part: the package's name stands for its plugin and, among several variants, for the one
  // called `default`. The others are named with the command that picks one.
  const usual = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail');
  assert.equal(usual.code, 0, usual.stderr);
  assert.match(
    usual.stdout,
    /layout\.app now uses rail:default \(bitakit\.config\.ts\)\.\n {2}Its other variants: rail:compact\. Pick one with: npx bitakit shell use <name>\n/,
  );
  const exact = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail:compact');
  assert.equal(exact.code, 0, exact.stderr);
  assert.match(exact.stdout, /layout\.app now uses rail:compact/);
  assert.doesNotMatch(exact.stdout, /Its other variants/, 'an exact name needs no hint');
  assert.equal((await bitakit(root, 'shell', 'reset')).code, 0);
  const open = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail', '--part', 'layout.error');
  assert.equal(open.code, 1);
  assert.match(open.stderr, /"rail" fits several candidates: rail:fancy, rail:plain/);
  const auth = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail', '--part', 'layout.auth');
  assert.equal(auth.code, 0, auth.stderr);
  assert.match(auth.stdout, /layout\.auth now uses rail:split/);
  assert.equal((await bitakit(root, 'shell', 'reset', '--part', 'layout.auth')).code, 0);

  // The whole set: what is decided is written, the rest is listed with its command.
  const all = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail', '--all');
  assert.equal(all.code, 0, all.stderr);
  assert.match(all.stdout, /screen\.not-found now uses rail \(bitakit\.config\.ts\)/);
  assert.match(all.stdout, /layout\.auth now uses rail:split/);
  assert.match(
    all.stdout,
    /layout\.app now uses rail:default \(bitakit\.config\.ts\)\.\n {2}Its other variants: rail:compact\. Pick one with: npx bitakit shell use <name>\n/,
  );
  assert.match(
    all.stdout,
    /Still to choose, because it offers several there:\n {2}layout\.error: rail:fancy, rail:plain\n {4}npx bitakit shell use <name> --part layout\.error\n/,
  );
  const config = await readFile(path.join(root, 'bitakit.config.ts'), 'utf8');
  assert.match(config, /'layout\.app': 'rail:default'/);
  assert.match(config, /'layout\.auth': 'rail:split'/);
  assert.match(config, /'screen\.not-found': 'rail'/);
  assert.doesNotMatch(config, /layout\.error/);

  const variant = await bitakit(root, 'shell', 'use', '@acme/bitakit-rail:compact', '--all');
  assert.equal(variant.code, 0, variant.stderr);
  assert.match(variant.stdout, /layout\.app now uses rail:compact/);
  assert.match(variant.stdout, /layout\.auth already uses rail:split/);
  assert.match(variant.stdout, /Still to choose[^]*layout\.error: rail:fancy, rail:plain/);

  const both = await bitakit(root, 'shell', 'use', 'rail', '--all', '--part', 'layout.auth');
  assert.equal(both.code, 1);
  assert.match(both.stderr, /Use --all or --part, not both\./);
  const nobody = await bitakit(root, 'shell', 'use', 'nobody', '--all');
  assert.equal(nobody.code, 1);
  assert.match(nobody.stderr, /"nobody" fills no replaceable part of this app/);
});
