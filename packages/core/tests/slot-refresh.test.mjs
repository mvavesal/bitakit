// The slot registry computes again only what a change can have touched. The first test drives it
// through random operations, some of them from inside its observers, and after each one compares
// every attachment and every slot with a state worked out from scratch: a change the registry
// fails to notice leaves a state behind that differs, or an attachment that never told its
// contributor that it is attached. The second counts what the registry reads, so it fails when
// the registry computes more than a change touched. The others hold single moments in which a
// change arrives while the registry is in the middle of its work.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PluginScope,
  createActionList,
  createRuntime,
  defineAction,
  definePlugin,
  defineSlot,
} from '../dist/core.js';
import { SlotRuntime } from '../dist/slots/runtime.js';
import { createLifecycleState } from '../dist/lifecycle/state.js';

function seeded(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const plugins = ['app', 'a', 'b', 'c', 'd'];
const phases = ['idle', 'starting', 'ready', 'ready', 'ready', 'stopping', 'stopped', 'failed'];
const actionIds = ['a.open', 'b.run', 'c.save', 'app.home'];
const kinds = [
  ['bar', 'actions', 'list'],
  ['one', 'component', 'single'],
  ['parts', 'component', 'list'],
  ['data', 'data', 'list'],
];
const schema = {
  parse(input) {
    if (input === 'bad') throw new Error('bad data');
    return input;
  },
};
const declare = (owner, [name, accepts, policy]) =>
  Object.freeze({
    id: `${owner}.${name}`,
    plugin: owner,
    kind: 'slot',
    accepts,
    policy,
    conflict: 'error',
    ...(accepts === 'data' ? { schema } : {}),
  });

/** `reentry`: the share of observer calls that change something themselves. */
async function sequence(seed, steps, reentry = 0.05) {
  // Two streams: the steps of the sequence, and what observers do in between. How often the
  // registry notifies then never shifts the steps of a seed.
  const stepStream = seeded(seed);
  const observerStream = seeded(seed ^ 0x5bd1e995);
  let random = stepStream;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const chance = (share) => random() < share;
  const lifecycle = createLifecycleState(
    plugins,
    [],
    () => {},
    () => {},
  );
  const list = createActionList();
  const registrations = new Map();
  const claimed = new Set();
  let definitions = plugins
    .slice(0, 3)
    .flatMap((owner) => kinds.map((kind) => declare(owner, kind)));
  const registry = new SlotRuntime(
    definitions,
    lifecycle.state,
    list,
    () => {},
    () => {},
    'app',
  );
  const scopes = new Map();
  const slotsOf = (plugin) => {
    if (!scopes.has(plugin)) {
      const scope = new PluginScope(list, new Map());
      scopes.set(plugin, { scope, slots: registry.bind(scope, plugin) });
    }
    return scopes.get(plugin);
  };
  /** Every attachment the test made: what it contributes and whether it should still be there. */
  const made = [];
  let depth = 0;
  /** The test's own refresh before it compares: observers leave everything as it is. */
  let settling = false;
  let replacing = false;
  const watched = new Set();
  const watch = () => {
    for (const { id } of definitions)
      if (!watched.has(id)) {
        watched.add(id);
        registry.reader.subscribe(id, reenter);
      }
  };
  const phaseOf = (plugin) => {
    const state = lifecycle.state.get();
    const entry = state.plugins.find((item) => item.id === plugin);
    if (!entry) return 'blocked';
    return state.cleanup === 'pending' ? 'stopping' : entry.phase;
  };
  const shown = (actionId) => !!list.get(actionId) && !list.get(actionId).internal;

  const operations = [
    [
      30,
      'attach',
      () => {
        const plugin = pick(plugins);
        const target = pick(definitions);
        const contribution = { slot: target.id };
        if (target.accepts === 'actions') contribution.actionId = pick(actionIds);
        else if (target.accepts === 'component') contribution.component = 'widget';
        else contribution.data = pick(['ok', 'ok', 'bad']);
        if (chance(0.3)) contribution.key = pick(['k1', 'k2']);
        if (chance(0.5)) contribution.order = pick([0, 1, -1, 5]);
        const owner = slotsOf(plugin);
        const availability = chance(0.8) ? 'wait' : 'require';
        // Listed before it is attached: an observer that runs during the attachment may close
        // this scope or drop this slot, and that ends this attachment like any other.
        const record = { handle: undefined, plugin, contribution, scope: owner.scope, gone: false };
        made.push(record);
        try {
          record.handle = owner.slots.attach(contribution, { availability });
        } catch {
          // A conflict, a missing Action or an owner that is not ready: nothing was attached.
          made.splice(made.indexOf(record), 1);
          return;
        }
        // An attachment tells its contributor once that it is attached; the steps below check it.
        record.handle.ready.then(
          () => (record.told = true),
          () => {},
        );
        record.handle.subscribe(reenter);
      },
    ],
    [
      10,
      'dispose',
      () => {
        const record = made.length ? pick(made) : undefined;
        // Without a handle it is being attached right now, by the operation this one runs inside.
        if (!record?.handle) return;
        record.gone = true;
        record.handle.dispose();
      },
    ],
    [
      20,
      'phase',
      () =>
        lifecycle.plugin(
          pick(plugins),
          pick(phases),
          chance(0.2) ? { message: 'failed' } : undefined,
        ),
    ],
    [
      4,
      'plugins',
      () => {
        const id = pick(plugins);
        const current = lifecycle.state.get().plugins;
        lifecycle.update({
          plugins: Object.freeze(
            current.some((item) => item.id === id)
              ? current.filter((item) => item.id !== id)
              : [
                  ...current,
                  Object.freeze({ id, plugin: id, enabled: true, phase: pick(phases), since: 0 }),
                ],
          ),
        });
      },
    ],
    [
      3,
      'cleanup',
      () => lifecycle.update({ cleanup: pick(['none', 'none', 'pending', 'complete']) }),
    ],
    [3, 'generation', () => lifecycle.update({ generation: lifecycle.state.get().generation + 1 })],
    [
      12,
      'register',
      () => {
        const id = pick(actionIds);
        // Claimed first: the list tells its observers while it registers, and one of them may
        // come back here for the same ID.
        if (registrations.has(id) || claimed.has(id)) return;
        claimed.add(id);
        try {
          registrations.set(id, list.register({ id, internal: chance(0.2), execute() {} }));
        } finally {
          claimed.delete(id);
        }
      },
    ],
    [
      5,
      'unregister',
      () => {
        const id = pick(actionIds);
        const registration = registrations.get(id);
        // One operation per Action at a time, as above: the list tells its observers while it
        // removes the Action too.
        if (!registration || claimed.has(id)) return;
        claimed.add(id);
        try {
          registration.unregister();
        } finally {
          claimed.delete(id);
          registrations.delete(id);
        }
      },
    ],
    [5, 'update', () => registrations.get(pick(actionIds))?.update({ title: `Title ${random()}` })],
    [
      3,
      'close',
      () => {
        const plugin = pick(plugins);
        const owner = scopes.get(plugin);
        if (!owner) return;
        scopes.delete(plugin);
        for (const record of made) if (record.scope === owner.scope) record.gone = true;
        owner.scope.close();
      },
    ],
    [
      3,
      'replace',
      () => {
        // The registry takes one list of declarations at a time: an observer that runs while a
        // list is being taken up does not hand in another one.
        if (replacing) return;
        const mode = pick(['drop', 'add', 'owner']);
        if (mode === 'drop' && definitions.length > 4) {
          const dropped = pick(definitions);
          definitions = definitions.filter((item) => item !== dropped);
          watched.delete(dropped.id);
          for (const record of made)
            if (record.contribution.slot === dropped.id) record.gone = true;
        } else if (mode === 'add') {
          const added = declare(pick(plugins), pick(kinds));
          if (!definitions.some((item) => item.id === added.id))
            definitions = [...definitions, added];
        } else {
          const moved = pick(definitions);
          definitions = definitions.map((item) =>
            item === moved ? Object.freeze({ ...item, plugin: pick(plugins) }) : item,
          );
        }
        replacing = true;
        try {
          registry.replace(definitions);
        } finally {
          replacing = false;
        }
        watch();
      },
    ],
  ];
  const total = operations.reduce((sum, [weight]) => sum + weight, 0);
  const history = [];
  function operate() {
    let roll = random() * total;
    for (const [weight, name, run] of operations)
      if ((roll -= weight) < 0) {
        history.push(depth ? `(${name})` : name);
        run();
        return;
      }
  }
  /** Now and then an observer changes something itself, as a real one may. */
  function reenter() {
    if (settling || depth >= 2 || observerStream() >= reentry) return;
    const outer = random;
    random = observerStream;
    depth++;
    try {
      operate();
    } finally {
      depth--;
      random = outer;
    }
  }

  watch();
  for (let step = 0; step < steps; step++) {
    operate();
    // Data is validated a few ticks after it is attached, and its observers may attach more.
    let ran;
    do {
      ran = history.length;
      for (let tick = 0; tick < 4; tick++) await Promise.resolve();
    } while (history.length !== ran);
    // A refresh without a change: the registry has to be up to date with what it was told.
    settling = true;
    lifecycle.update({});
    settling = false;
    const state = lifecycle.state.get();
    const where = `seed ${seed}, step ${step} (${history.slice(-6).join(', ')})`;
    for (const record of made) {
      const { contribution, plugin, handle } = record;
      const actual = handle.get();
      // What was attached a step ago has had the ticks in between to tell its contributor. A
      // registry that leaves a pass in the middle and forgets the attachment never tells it.
      assert.ok(
        !record.attached || record.told,
        `${where}: ${actual.id} was attached and its contributor was never told`,
      );
      record.attached = actual.phase === 'attached';
      const owner = definitions.find((item) => item.id === contribution.slot)?.plugin;
      if (record.gone || contribution.data === 'bad') {
        assert.ok(['detached', 'failed'].includes(actual.phase), `${where}: ${actual.id} is gone`);
        continue;
      }
      const reason =
        phaseOf(owner) !== 'ready'
          ? 'owner-unavailable'
          : phaseOf(plugin) !== 'ready'
            ? 'contributor-unavailable'
            : contribution.actionId && !shown(contribution.actionId)
              ? 'action-unavailable'
              : undefined;
      assert.deepEqual(
        { phase: actual.phase, reason: actual.reason, generation: actual.generation },
        { phase: reason ? 'pending' : 'attached', reason, generation: state.generation },
        `${where}: attachment ${actual.id} in ${contribution.slot}`,
      );
    }
    for (const slot of definitions) {
      const actual = registry.reader.get(slot.id);
      const attached = made
        .filter(
          (record) =>
            record.contribution.slot === slot.id &&
            !record.gone &&
            record.handle.get().phase === 'attached',
        )
        .sort((first, second) => (first.contribution.order ?? 0) - (second.contribution.order ?? 0))
        .map((record) => record.handle.get().id);
      assert.deepEqual(
        {
          phase: actual.phase,
          failure: actual.failure,
          generation: actual.generation,
          items: actual.items.map((item) => item.id),
        },
        {
          phase: phaseOf(slot.plugin),
          failure: state.plugins.find((item) => item.id === slot.plugin)?.failure,
          generation: state.generation,
          items: attached,
        },
        `${where}: slot ${slot.id}`,
      );
    }
  }
  return made.length;
}

test('after any sequence of changes every attachment and slot equals a state computed from scratch', async () => {
  let attachments = 0;
  for (let seed = 1; seed <= 60; seed++) attachments += await sequence(seed, 200);
  // The same again with observers that change something on every second notification: most of
  // these changes arrive while the registry is in the middle of a refresh.
  for (let seed = 1; seed <= 40; seed++) attachments += await sequence(seed, 200, 0.5);
  assert.ok(attachments > 5000, `the sequences attached ${attachments} contributions`);
});

/**
 * A lifecycle that counts how often the phase and the failure of its plugins are read. The
 * registry reads a plugin's phase for every attachment state and every slot state it computes,
 * and a failure once per slot state, so the counts say how much it computed: the same number on
 * every machine, where a time would measure the machine.
 */
function countedLifecycle(ids) {
  const lifecycle = createLifecycleState(
    ids,
    [],
    () => {},
    () => {},
  );
  const reads = { phase: 0, failure: 0 };
  const entries = new WeakMap();
  const lists = new WeakMap();
  const states = new WeakMap();
  // One counting entry per entry and one list per list: the registry tells what changed by
  // comparing these objects, exactly as it does with the lifecycle's own.
  const counted = (entry) => {
    if (!entries.has(entry))
      entries.set(
        entry,
        new Proxy(entry, {
          get(target, key, receiver) {
            if (key === 'phase' || key === 'failure') reads[key]++;
            return Reflect.get(target, key, receiver);
          },
        }),
      );
    return entries.get(entry);
  };
  const state = {
    get() {
      const actual = lifecycle.state.get();
      if (!states.has(actual)) {
        if (!lists.has(actual.plugins))
          lists.set(actual.plugins, Object.freeze(actual.plugins.map(counted)));
        states.set(actual, Object.freeze({ ...actual, plugins: lists.get(actual.plugins) }));
      }
      return states.get(actual);
    },
    subscribe: lifecycle.state.subscribe,
  };
  return { lifecycle, state, reads };
}

test('the registry computes an attachment or a slot again only when its owner or its contributor changed', () => {
  /** What the registry reads while an app of `size` plugins starts, and for single changes after. */
  const work = (size) => {
    const features = Array.from({ length: size }, (_, index) => `feature${index}`);
    const { lifecycle, state, reads } = countedLifecycle(['shell', 'asleep', ...features]);
    const list = createActionList();
    list.register({ id: 'shell.home', execute() {} });
    const registry = new SlotRuntime(
      [
        declare('shell', ['parts', 'component', 'list']),
        // Its owner never starts: what is attached here never gets as far as its Action.
        declare('asleep', ['bar', 'actions', 'list']),
        ...features.map((id) => declare(id, ['parts', 'component', 'list'])),
      ],
      state,
      list,
      () => {},
      () => {},
      'app',
    );
    const since = (before) => ({
      phase: reads.phase - before.phase,
      failure: reads.failure - before.failure,
    });
    const handles = [];
    let before = { ...reads };
    lifecycle.plugin('shell', 'ready');
    for (const id of features) {
      lifecycle.plugin(id, 'starting');
      const slots = registry.bind(new PluginScope(list, new Map()), id);
      for (const slot of ['shell.parts', 'shell.parts', `${id}.parts`, `${id}.parts`])
        handles.push(slots.attach({ slot, component: 'widget' }, { availability: 'wait' }));
      handles.push(
        slots.attach({ slot: 'asleep.bar', actionId: 'shell.home' }, { availability: 'wait' }),
      );
      lifecycle.plugin(id, 'ready');
    }
    const start = since(before);
    // The start did attach everything: four placements per plugin are shown, the fifth waits.
    assert.equal(handles.filter((handle) => handle.get().phase === 'attached').length, size * 4);
    assert.equal(registry.reader.get('shell.parts').items.length, size * 2);
    assert.equal(registry.reader.get('asleep.bar').items.length, 0);

    before = { ...reads };
    lifecycle.plugin('feature3', 'stopping');
    const one = since(before);
    assert.equal(registry.reader.get('shell.parts').items.length, size * 2 - 2);

    before = { ...reads };
    const registration = list.register({ id: 'shell.more', execute() {} });
    registration.update({ title: 'More' });
    registration.unregister();
    const actions = since(before);
    return { start, one, actions };
  };
  const small = work(10);
  const medium = work(20);
  const large = work(40);
  // Every plugin of the start costs the same, however many there are: from 20 to 40 plugins the
  // registry reads exactly twice what it reads from 10 to 20. A registry that computes every
  // attachment again on each change reads four times as much there.
  for (const kind of ['phase', 'failure']) {
    const step = medium.start[kind] - small.start[kind];
    assert.ok(step > 0, `the start read no ${kind}`);
    assert.equal(
      large.start[kind] - medium.start[kind],
      2 * step,
      `${kind} reads of a start with 10, 20 and 40 plugins: ${[small, medium, large].map((size) => size.start[kind]).join(', ')}`,
    );
  }
  // One plugin that stops concerns its own attachments and slots and the slots it shows in.
  assert.ok(small.one.phase > 0 && small.one.failure > 0, 'the stopped plugin was computed');
  assert.deepEqual(large.one, small.one, 'one stopped plugin among 40 and among 10');
  // An Action that comes, changes and goes concerns no placement that never got as far as its
  // Action, and no component.
  assert.deepEqual(small.actions, { phase: 0, failure: 0 });
  assert.deepEqual(large.actions, { phase: 0, failure: 0 });
});

test('an attachment is completed after its observer changed readiness in the middle of a refresh', async () => {
  const lifecycle = createLifecycleState(
    ['owner', 'writer', 'other'],
    [],
    () => {},
    () => {},
  );
  const list = createActionList();
  const registration = list.register({ id: 'writer.run', execute() {} });
  const bar = declare('owner', ['bar', 'actions', 'list']);
  const registry = new SlotRuntime(
    [bar],
    lifecycle.state,
    list,
    () => {},
    () => {},
    'app',
  );
  const slots = registry.bind(new PluginScope(list, new Map()), 'writer');
  lifecycle.plugin('writer', 'ready');
  const handle = slots.attach({ slot: bar.id, actionId: 'writer.run' }, { availability: 'wait' });
  // The observer runs while the registry is bringing this very attachment up to date, and what
  // it does starts another pass: the registry leaves the running one before it has completed
  // the attachment, so the next pass has to look at it again.
  handle.subscribe((state) => {
    if (state.phase === 'attached') lifecycle.plugin('other', 'ready');
  });
  let completed = false;
  void handle.ready.then(() => (completed = true));
  lifecycle.plugin('owner', 'ready');
  for (let tick = 0; tick < 4; tick++) await Promise.resolve();
  assert.equal(handle.get().phase, 'attached');
  assert.ok(completed, 'the attachment told its contributor that it is attached');
  assert.equal(registry.reader.get(bar.id).items.length, 1);
  // It follows its Action from then on, like an attachment completed in one pass.
  registration.unregister();
  assert.deepEqual(
    [handle.get().phase, handle.get().reason],
    ['pending', 'action-unavailable'],
    'the placement left with its Action',
  );
  assert.equal(registry.reader.get(bar.id).items.length, 0);
});

test('a declaration replaced from inside an attachment observer is noticed by the next refresh', () => {
  const lifecycle = createLifecycleState(
    ['owner', 'writer', 'other'],
    [],
    () => {},
    () => {},
  );
  const list = createActionList();
  const surface = declare('owner', ['surface', 'component', 'list']);
  const registry = new SlotRuntime(
    [surface],
    lifecycle.state,
    list,
    () => {},
    () => {},
    'app',
  );
  const slots = registry.bind(new PluginScope(list, new Map()), 'writer');
  lifecycle.plugin('writer', 'ready');
  const handle = slots.attach({ slot: surface.id, component: 'widget' }, { availability: 'wait' });
  // The observer runs while the registry is bringing this very attachment up to date.
  handle.subscribe((state) => {
    if (state.phase === 'attached') registry.replace([{ ...surface, plugin: 'other' }]);
  });
  lifecycle.plugin('owner', 'ready');
  assert.equal(handle.get().phase, 'attached');
  lifecycle.update({});
  assert.equal(handle.get().reason, 'owner-unavailable', 'the new owner is not ready');
  assert.equal(registry.reader.get(surface.id).items.length, 0);
});

test('an Action shown under another spelling of its ID leaves the slot the moment the Action loses its name', async () => {
  // While an Action is removed, its name is gone before the Action list publishes a new state,
  // and its cleanups run in between: a refresh there finds "Tools.Run" no longer resolved, while
  // the registered spelling still answers from the published state. The registry keeps an
  // attachment's lookup while the list is unchanged, so it has to notice the names too.
  const log = [];
  const watch = (handle) =>
    handle.subscribe((state) =>
      log.push(`${state.id}: ${state.phase}${state.reason ? ` (${state.reason})` : ''}`),
    );
  const shows = (id, actionId) =>
    definePlugin({
      id,
      setup: ({ scope }) => {
        watch(scope.slots.attach({ slot: 'toolbar', actionId }, { availability: 'wait' }));
      },
    });
  const runtime = createRuntime({
    plugins: [
      definePlugin({
        id: 'tools',
        actions: { run: defineAction({ title: 'Run', slots: ['toolbar'], execute() {} }) },
      }),
      shows('exact', 'tools.run'),
      shows('other', 'Tools.Run'),
    ],
    slots: { toolbar: defineSlot({ accepts: 'actions' }) },
  });
  const stop = runtime.mount();
  await runtime.ready;
  runtime.slots.subscribe('toolbar', (snapshot) =>
    log.push(`toolbar: [${snapshot.items.map((item) => item.actionId).join(', ')}]`),
  );
  log.length = 0;
  const result = await runtime.plugins.disable('tools', { dependents: 'refuse' });
  assert.equal(result.status, 'applied');
  assert.deepEqual(log.slice(0, 5), [
    // The Action's own placement goes first, with the Action.
    'toolbar: [tools.run, Tools.Run]',
    'other:2: pending (action-unavailable)',
    'toolbar: [tools.run]',
    'exact:1: pending (action-unavailable)',
    'toolbar: []',
  ]);
  await stop();
});

test('a slot declared again takes up an attachment that outlived its earlier declaration', async () => {
  // A contributor that attaches again when its attachment is detached does so while the slot's
  // attachments are being disposed, just before the declaration goes: that attachment outlives
  // the declaration. A version of the owner that declares the slot again shows it, as before the
  // registry kept every slot's attachments in a set of the declaration.
  const errors = [];
  const original = console.error;
  console.error = (...parts) => errors.push(parts);
  const owner = (version, withParts) =>
    definePlugin({
      id: 'owner',
      metadata: { version },
      slots: withParts ? { parts: defineSlot({ accepts: 'component' }) } : {},
    });
  let handle;
  let slots;
  const guest = definePlugin({
    id: 'guest',
    setup: ({ scope }) => {
      slots = scope.slots;
      const attach = () => {
        handle = scope.slots.attach(
          { slot: 'owner.parts', id: 'widget', component: 'widget' },
          { availability: 'wait' },
        );
        handle.subscribe((state) => {
          if (state.phase !== 'detached') return;
          try {
            attach();
          } catch {
            // The contributor's own scope has ended.
          }
        });
      };
      attach();
    },
  });
  try {
    const runtime = createRuntime({ plugins: [owner('1', true), guest] });
    const stop = runtime.mount();
    await runtime.ready;
    const shown = () => runtime.slots.get('owner.parts').items.map((item) => item.id);
    assert.deepEqual(shown(), ['guest:widget']);
    await runtime.plugins.replace(['owner'], [owner('2', false)]);
    assert.equal(runtime.slots.has('owner.parts'), false);
    const again = await runtime.plugins.replace(['owner'], [owner('3', true)]);
    assert.equal(again.status, 'applied');
    assert.deepEqual(shown(), ['guest:widget'], 'the slot shows the attachment that waited');
    assert.equal(handle.get().phase, 'attached');
    // It is this slot's attachment in every respect: the same ID cannot be attached twice.
    assert.throws(
      () => slots.attach({ slot: 'owner.parts', id: 'widget', component: 'second' }),
      /conflicts with "guest:widget"/,
    );
    await stop().catch(() => undefined);
  } finally {
    console.error = original;
  }
});
