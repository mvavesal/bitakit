// Performance gate of the client runtime: what an app with many plugins pays to start in the
// browser and to read its own state. It counts the work wherever it can (lookups here, what the
// slot registry computes in slot-refresh.test.mjs), because a count is the same on every machine.
// The three time limits that remain are coarse on purpose. `node bench/client-start.mjs` prints
// the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createActionList,
  createRuntime,
  createRuntimeController,
  definePlugin,
  inspectRuntime,
  observeRuntimeInventory,
} from '../dist/core.js';
import { resolveKey, resolveName, resolveProperty } from '../dist/name-resolution.js';
import { lifecycleEntry } from '../dist/lifecycle/state.js';
import { composition, controllerStartTime, lookups, startTime } from '../bench/client-start.mjs';

test('a key or a property resolves exactly as resolveName resolves it over the same names', () => {
  const answer = (resolve) => {
    try {
      return resolve();
    } catch (error) {
      return `throws ${error.message}`;
    }
  };
  const names = ['Mail', 'mail', 'Store', 'files.open', 'toString'];
  const record = Object.fromEntries(names.map((name) => [name, true]));
  // `Object.keys` lists neither of these, so neither may answer for its own spelling.
  Object.defineProperty(record, 'Hidden', { value: true, enumerable: false });
  const inherited = Object.create({ Parent: true });
  inherited.child = true;
  for (const name of [
    'Mail',
    'mail',
    'MAIL',
    'store',
    'Store',
    'FILES.OPEN',
    'missing',
    'tostring',
  ]) {
    const expected = answer(() => resolveName(name, names));
    assert.equal(
      answer(() => resolveKey(name, new Set(names))),
      expected,
      `Set: ${name}`,
    );
    assert.equal(
      answer(() => resolveKey(name, new Map(names.map((key) => [key, 1])))),
      expected,
      `Map: ${name}`,
    );
    assert.equal(
      answer(() => resolveProperty(name, record)),
      expected,
      `record: ${name}`,
    );
  }
  assert.throws(() => resolveKey('MAIL', new Set(names)), /Ambiguous/);
  for (const name of ['Hidden', 'hidden', 'constructor'])
    assert.equal(resolveProperty(name, record), resolveName(name, Object.keys(record)), name);
  for (const name of ['Parent', 'parent', 'CHILD'])
    assert.equal(resolveProperty(name, inherited), resolveName(name, Object.keys(inherited)), name);
  // Where a listed key differs only in case from one that is not listed, the listed key answers:
  // a lookup that took the unlisted property for a registered name would answer with itself.
  const shadowed = Object.create({ Parent: true });
  Object.assign(shadowed, { hidden: 1, Constructor: 2, tostring: 3, parent: 4 });
  Object.defineProperty(shadowed, 'Hidden', { value: true, enumerable: false });
  for (const [name, listed] of [
    ['Hidden', 'hidden'],
    ['constructor', 'Constructor'],
    ['toString', 'tostring'],
    ['Parent', 'parent'],
  ]) {
    assert.equal(resolveName(name, Object.keys(shadowed)), listed, `resolveName: ${name}`);
    assert.equal(resolveProperty(name, shadowed), listed, `record: ${name}`);
  }
  // A name that is no text is refused as before, also when it would convert to a registered key.
  const odd = { 42: true, null: true, open: true };
  for (const name of [42, null, ['open']])
    assert.equal(
      answer(() => resolveProperty(name, odd)),
      answer(() => resolveName(name, Object.keys(odd))),
      String(name),
    );
});

test('a name in its registered spelling is answered without reading the other names', () => {
  // Generated code always uses the registered spelling, so this is every lookup of an app's start.
  // Reading all the names for it made one lookup cost as much as the app has names. Counted, not
  // timed: the count is the same on every machine.
  let listed = 0;
  const record = new Proxy(
    { 'files.open': 1, Mail: 2 },
    {
      ownKeys(target) {
        listed++;
        return Reflect.ownKeys(target);
      },
    },
  );
  for (let call = 0; call < 3; call++) {
    assert.equal(resolveProperty('files.open', record), 'files.open');
    assert.equal(resolveProperty('Mail', record), 'Mail');
  }
  assert.equal(listed, 0, 'a registered spelling listed the keys of the record');
  assert.equal(resolveProperty('FILES.OPEN', record), 'files.open');
  assert.equal(listed, 1, 'another spelling reads the names once');

  for (const Kind of [Set, Map]) {
    let read = 0;
    class Counted extends Kind {
      keys() {
        read++;
        return super.keys();
      }
    }
    const names = ['files.open', 'Mail'];
    const keys = Kind === Set ? new Counted(names) : new Counted(names.map((name) => [name, 1]));
    for (let call = 0; call < 3; call++) assert.equal(resolveKey('files.open', keys), 'files.open');
    assert.equal(read, 0, `a registered spelling read the keys of the ${Kind.name}`);
    assert.equal(resolveKey('mail', keys), 'Mail');
    assert.equal(read, 1, `another spelling reads the keys of the ${Kind.name} once`);
  }

  // A plugin's lifecycle entry: the list is read once, when the first plugin is asked for.
  let walked = 0;
  const entries = new Proxy(
    Object.freeze(
      ['app', 'mail', 'files'].map((id) => Object.freeze({ id, plugin: id, phase: 'ready' })),
    ),
    {
      get(target, key, receiver) {
        if (key === Symbol.iterator || key === 'find' || key === 'length') walked++;
        return Reflect.get(target, key, receiver);
      },
    },
  );
  assert.equal(lifecycleEntry(entries, 'files').id, 'files');
  const first = walked;
  assert.ok(first > 0, 'the first lookup reads the list');
  for (const id of ['app', 'mail', 'files', 'missing', 'files'])
    assert.equal(lifecycleEntry(entries, id)?.id, id === 'missing' ? undefined : id);
  assert.equal(walked, first, 'a later lookup read the list of entries again');
});

test('twice the plugins look an Action up exactly twice as often while they start', async () => {
  // The whole start, counted on the Action list the runtime is given: every lookup the runtime
  // and its slot registry make. Each plugin costs the same number, however many there are (54
  // here). A registry that computes every placement again on each change makes four times as
  // many lookups for twice the plugins.
  const counted = async (plugins) => {
    const actions = createActionList();
    const get = actions.get;
    let count = 0;
    actions.get = (id) => {
      count++;
      return get(id);
    };
    const runtime = createRuntime(composition(plugins), { actions });
    const stop = runtime.mount();
    await runtime.ready;
    const started = count;
    await stop();
    return started;
  };
  const [small, medium, large] = [await counted(20), await counted(40), await counted(80)];
  assert.ok(medium > small, 'the start looked no Action up');
  assert.equal(
    large - medium,
    2 * (medium - small),
    `Action lookups of a start with 20, 40 and 80 plugins: ${small}, ${medium}, ${large}`,
  );
});

test('reading readiness, a slot and an Action costs the same in an app of 10 and of 160 plugins', async () => {
  // Before the names were indexed, one readiness read cost 3 µs with 10 plugins and 126 µs with
  // 80: every read compared the plugin with every other one. Absolute timings measure the
  // machine, so the gate compares a large app with a small one on the same machine, and its
  // limit sits far above what a busy machine adds.
  const kinds = ['ready', 'slot', 'action'];
  const best = async (plugins) => {
    const result = { ready: Infinity, slot: Infinity, action: Infinity };
    for (let attempt = 0; attempt < 3; attempt++) {
      const run = await lookups(plugins, 5000);
      for (const kind of kinds) result[kind] = Math.min(result[kind], run[kind]);
    }
    return result;
  };
  const small = await best(10);
  const large = await best(160);
  const shown = (size) => kinds.map((kind) => `${kind} ${size[kind].toFixed(3)} µs`).join(', ');
  for (const kind of kinds)
    assert.ok(
      large[kind] <= small[kind] * 3 + 0.5,
      `a ${kind} read grew with the plugins (10 plugins: ${shown(small)}; 160: ${shown(large)})`,
    );
});

test('160 plugins start within five seconds', async () => {
  // A coarse limit on purpose. The rules that keep the start short are counted, not timed: a name
  // in its registered spelling above, the slot registry in tests/slot-refresh.test.mjs. This one
  // only catches a start that grows out of all proportion again: these 160 plugins start in about
  // 0.1 s, and took 22.6 s when every step compared every name and computed every slot again.
  // A limit closer to the real time fails on a busy machine without a defect.
  const time = await startTime(160, 2);
  assert.ok(time <= 5000, `160 plugins started in ${time.toFixed(0)} ms`);
});

test('a start through the runtime controller, as a React app starts, stays near the bare runtime', async () => {
  // The controller publishes a snapshot of every plugin on each lifecycle notification, a few per
  // plugin. It compared every plugin with every other one there. Measured where that shows most,
  // many plugins with one Action each: the controller adds about two thirds to the bare runtime
  // (320 plugins: 61 ms and 102 ms), and added thirty-five times (2.2 s). The limit sits far from
  // both, and the two starts are measured in turns, so a busy machine slows both alike.
  let bare = Infinity;
  let controlled = Infinity;
  for (let turn = 0; turn < 3; turn++) {
    bare = Math.min(bare, await startTime(320, 1, 1));
    controlled = Math.min(controlled, await controllerStartTime(320, 1, 1));
  }
  assert.ok(
    controlled <= bare * 6 + 50,
    `320 plugins: bare runtime ${bare.toFixed(1)} ms, through the controller ${controlled.toFixed(1)} ms`,
  );
});

test('the controller keeps the entry of a plugin that says the same as before', async () => {
  const controller = createRuntimeController(composition(5, 1), {});
  const lists = [controller.get().plugins];
  const off = controller.subscribe(() => lists.push(controller.get().plugins));
  const stop = controller.mount();
  await controller.ready;
  await stop();
  off();
  assert.ok(lists.length > 10, `${lists.length} snapshots`);
  let kept = 0;
  let replaced = 0;
  for (let index = 1; index < lists.length; index++)
    for (const [position, entry] of lists[index].entries()) {
      const before = lists[index - 1][position];
      const same = before.phase === entry.phase && before.since === entry.since;
      assert.equal(entry === before, same, `${entry.id}: ${before.phase} -> ${entry.phase}`);
      assert.ok(Object.isFrozen(entry));
      same ? kept++ : replaced++;
    }
  // Most notifications concern one plugin, and every plugin went through its phases.
  assert.ok(kept > replaced, `${kept} kept, ${replaced} replaced`);
  assert.ok(replaced >= 6 * 3, `${replaced} replaced`);
  assert.deepEqual(
    lists.at(-1).map((entry) => [entry.id, entry.phase]),
    ['app', 'shell', 'feature0', 'feature1', 'feature2', 'feature3', 'feature4'].map((id) => [
      id,
      'stopped',
    ]),
  );
});

test('a reader of the declarations keeps one snapshot while the app starts and follows a switched plugin', async () => {
  // `plain` has no Action, slot or service: switching it reaches a reader through the lifecycle alone.
  const runtime = createRuntime({
    plugins: [...composition(6).plugins, definePlugin({ id: 'plain' })],
  });
  const declared = observeRuntimeInventory(runtime, { live: false });
  const full = observeRuntimeInventory(runtime);
  const snapshots = new Set();
  const running = new Set();
  let notified = 0;
  const off = [
    declared.subscribe(() => {
      notified++;
      snapshots.add(declared.get());
    }),
    full.subscribe(() => running.add(full.get())),
  ];
  const first = declared.get();
  const stop = runtime.mount();
  await runtime.ready;
  assert.ok(notified > 0, 'the start notified the reader');
  assert.deepEqual([...snapshots], [first], 'the start made no new snapshot');
  assert.equal(first.live, null);
  assert.deepEqual(first.static, inspectRuntime(runtime).static);
  assert.ok(running.size > 10, 'a reader of the running state followed the start');
  // A reader of the running state keeps one declarations object too, so a consumer can memoize on it.
  const declarations = full.get().static;
  assert.ok(
    [...running].every((snapshot) => snapshot.static === declarations),
    'the running state changed, the declarations object did not',
  );
  assert.deepEqual(declarations, first.static);
  assert.equal(full.get().live.phase, 'ready');

  assert.equal(
    (await runtime.plugins.disable('feature5', { dependents: 'refuse' })).status,
    'applied',
  );
  const after = declared.get();
  assert.notEqual(after, first, 'a switched plugin makes a new snapshot');
  assert.equal(after.static.plugins.find((plugin) => plugin.id === 'feature5').enabled, false);
  assert.equal(after.live, null);
  assert.notEqual(full.get().static, declarations, 'the other reader follows the switch as well');
  assert.deepEqual(full.get().static, after.static);
  assert.equal(declared.get(), after, 'reading again makes no new snapshot');

  // The reader tells its subscribers about a switch, also one that changes no Action and no slot:
  // a subscriber outside React has nothing else that calls it.
  const told = [];
  off.push(declared.subscribe(() => told.push(declared.get())));
  assert.equal(
    (await runtime.plugins.disable('plain', { dependents: 'refuse' })).status,
    'applied',
  );
  assert.ok(
    told.length > 0,
    'the switch of a plugin without Actions or slots reached the subscriber',
  );
  assert.notEqual(told.at(-1), after, 'the subscriber read a new snapshot');
  assert.equal(told.at(-1).static.plugins.find((plugin) => plugin.id === 'plain').enabled, false);
  for (const release of off) release();
  await stop();
});
