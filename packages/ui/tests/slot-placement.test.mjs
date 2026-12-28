import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createElement as h,
  act,
  Component,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { defineAction, defineService, defineSlot } from '@bitakit/core';
import { BitaKitRuntimeProvider, Action, PluginSlot, useSlot, useBitaKit } from '../dist/index.js';
import { installDom, mount, click, tick, deferred, silenced } from './support.mjs';
installDom();

test('two outlets bind one Action independently, with live presentation and per-input pending', async () => {
  const gate = deferred(),
    calls = [];
  let runtime;
  const config = {
    slots: { members: defineSlot({ accepts: 'actions', payload: { parse: (value) => value } }) },
    services: { label: defineService(({ store }) => store('Remove')) },
    actions: {
      remove: defineAction({
        slots: [{ slot: 'members', input: ({ payload }) => payload.id }],
        title: ({ input, services }) => `${services.label.get()} ${input}`,
        enabled: ({ input }) => input !== 'locked',
        visible: ({ input }) => input !== 'hidden',
        concurrency: 'per-input',
        execute: async ({ input }) => {
          calls.push(input);
          await gate.promise;
        },
      }),
      groupOnly: defineAction({ title: 'Not placed', groups: ['members'], execute() {} }),
    },
  };
  function Outlet({ id }) {
    const slot = useSlot('members', { payload: { id } });
    runtime = useBitaKit().runtime;
    return h(
      'section',
      { 'data-id': id },
      slot.items.map((item) => h(Action, { key: item.key, id: item.action }, h('button'))),
    );
  }
  const view = await mount(
    h(
      BitaKitRuntimeProvider,
      { config },
      ['ada', 'grace', 'locked', 'hidden'].map((id) => h(Outlet, { key: id, id })),
    ),
  );
  try {
    await act(tick);
    const buttons = () => [...view.container.querySelectorAll('button')];
    assert.deepEqual(
      buttons().map((x) => x.textContent),
      ['Remove ada', 'Remove grace', 'Remove locked'],
    );
    assert.equal(buttons()[2].disabled, true);
    await click(buttons()[1]);
    assert.deepEqual(calls, ['grace']);
    assert.equal(buttons()[0].disabled, false);
    assert.equal(buttons()[1].disabled, true);
    await act(() => runtime.services.label.set('Delete'));
    assert.equal(buttons()[0].textContent, 'Delete ada');
    gate.resolve();
    await act(tick);
    assert.equal(buttons()[1].disabled, false);
  } finally {
    gate.resolve();
    await view.unmount();
  }
});

test('outlet payload validation ignores stale completion and widgets receive the parsed payload', async () => {
  const first = deferred(),
    latest = deferred();
  const schema = {
    '~standard': {
      validate: async (input) => ({
        value: await (input.id === 'first' ? first.promise : latest.promise),
      }),
    },
  };
  const config = {
    slots: { footer: defineSlot({ accepts: 'component', payload: schema }) },
    ui: { slots: [{ slot: 'footer', component: ({ payload }) => h('b', null, payload.label) }] },
  };
  let state;
  function Probe({ id }) {
    state = useSlot('footer', { payload: { id } });
    return h(PluginSlot, { name: 'footer', payload: { id } });
  }
  const tree = (id) => h(BitaKitRuntimeProvider, { config }, h(Probe, { id }));
  const view = await mount(tree('first'));
  try {
    assert.equal(state.pending, true);
    await view.render(tree('latest'));
    await act(async () => {
      latest.resolve({ label: 'Current' });
      await tick();
    });
    assert.equal(view.container.textContent, 'Current');
    await act(async () => {
      first.resolve({ label: 'Stale' });
      await tick();
    });
    assert.equal(view.container.textContent, 'Current');
  } finally {
    await view.unmount();
  }
});

test('invalid payloads expose an outlet error without rendering stale contributions', async () => {
  const config = {
    slots: {
      panel: defineSlot({
        accepts: 'component',
        payload: {
          parse(value) {
            if (!value?.id) throw new Error('Member required');
            return value;
          },
        },
      }),
    },
    ui: { slots: [{ slot: 'panel', component: () => null }] },
  };
  let state;
  function Probe({ payload }) {
    state = useSlot('panel', { payload });
    return null;
  }
  const tree = (payload) => h(BitaKitRuntimeProvider, { config }, h(Probe, { payload }));
  const view = await mount(tree({ id: 'ada' }));
  try {
    await act(tick);
    assert.equal(state.items.length, 1);
    await view.render(tree({}));
    await act(tick);
    assert.match(state.error.message, /Member required/);
    assert.equal(state.items.length, 0);
    await view.render(tree({ id: 'grace' }));
    await act(tick);
    assert.equal(state.error, undefined);
    assert.equal(state.payload.id, 'grace');
    assert.equal(state.items.length, 1);
  } finally {
    await view.unmount();
  }
});

test('non-container payloads retain identity changes instead of comparing empty keys', async () => {
  let state;
  const config = {
    slots: {
      time: defineSlot({ accepts: 'component', payload: { parse: (value) => value.getTime() } }),
    },
  };
  function Probe({ payload }) {
    state = useSlot('time', { payload });
    return null;
  }
  const tree = (payload) => h(BitaKitRuntimeProvider, { config }, h(Probe, { payload }));
  const view = await mount(tree(new Date(10)));
  try {
    await act(tick);
    assert.equal(state.payload, 10);
    await view.render(tree(new Date(20)));
    await act(tick);
    assert.equal(state.payload, 20);
  } finally {
    await view.unmount();
  }
});

test('keyed body selection and per-outlet predicates never alter shared attachment membership', async () => {
  let runtime;
  const config = {
    slots: {
      body: defineSlot({
        accepts: 'component',
        policy: 'keyed',
        payload: { parse: (value) => value },
      }),
    },
    ui: {
      slots: ['a', 'b'].map((key) => ({
        slot: 'body',
        key,
        when: ({ payload }) => payload.allowed,
        component: ({ payload }) => h('p', null, `${key}:${payload.page}`),
      })),
    },
  };
  function Probe() {
    runtime = useBitaKit().runtime;
    return null;
  }
  const view = await mount(
    h(
      BitaKitRuntimeProvider,
      { config },
      h(Probe),
      h(PluginSlot, { name: 'body', entryKey: 'a', payload: { page: 'first', allowed: true } }),
      h(PluginSlot, { name: 'body', entryKey: 'b', payload: { page: 'second', allowed: false } }),
      h(PluginSlot, { name: 'body', entryKey: 'b', payload: { page: 'third', allowed: true } }),
    ),
  );
  try {
    await act(tick);
    assert.deepEqual(
      [...view.container.querySelectorAll('p')].map((x) => x.textContent),
      ['a:first', 'b:third'],
    );
    assert.equal(runtime.slots.get('body').items.length, 2);
  } finally {
    await view.unmount();
  }
});

test('a payload schema that answers at once never empties the outlet: its contribution stays mounted when the payload changes', async () => {
  let mounts = 0,
    unmounts = 0,
    fallbacks = 0,
    note;
  function Widget({ payload }) {
    const [text, setText] = useState('');
    note = setText;
    useEffect(() => {
      mounts++;
      return () => {
        unmounts++;
      };
    }, []);
    return h('b', null, `${payload.page} ${text}`.trim());
  }
  function Fallback() {
    fallbacks++;
    return h('i', null, 'fallback');
  }
  const config = {
    slots: { footer: defineSlot({ accepts: 'component', payload: { parse: (value) => value } }) },
    ui: { slots: [{ slot: 'footer', component: Widget }] },
  };
  let state;
  function Probe({ page }) {
    state = useSlot('footer', { payload: { page } });
    return h(PluginSlot, { name: 'footer', payload: { page }, fallback: h(Fallback) });
  }
  const tree = (page) => h(BitaKitRuntimeProvider, { config }, h(Probe, { page }));
  const view = await mount(tree('first'));
  try {
    await act(tick);
    assert.equal(view.container.textContent, 'first');
    // While the runtime starts, the outlet may show its fallback; from here on it must not.
    const before = fallbacks;
    await act(async () => note('kept'));
    await view.render(tree('second'));
    assert.equal(state.pending, false, 'the new payload is checked in the render that brings it');
    assert.equal(view.container.textContent, 'second kept', 'the contribution keeps its own state');
    await act(tick);
    assert.deepEqual(
      { mounts, unmounts, fallbacks: fallbacks - before },
      { mounts: 1, unmounts: 0, fallbacks: 0 },
    );
  } finally {
    await view.unmount();
  }
});

test('the server and the hydrating render check no payload: the fallback is sent, and a payload complete only in the browser shows its contribution after hydration', async () => {
  const { renderToString } = await import('react-dom/server');
  const { hydrateRoot } = await import('react-dom/client');
  const asked = [];
  const config = {
    slots: {
      card: defineSlot({
        accepts: 'component',
        payload: {
          parse(value) {
            asked.push(value.userId);
            if (typeof value.userId !== 'string') throw new Error('A person is required.');
            return value;
          },
        },
      }),
    },
    ui: { slots: [{ slot: 'card', component: ({ payload }) => h('b', null, payload.userId) }] },
  };
  const subscribe = () => () => {};
  function Outlet() {
    // Like a signed-in person: nobody on the server and while hydrating, known right after.
    const userId = useSyncExternalStore(
      subscribe,
      () => 'ada',
      () => undefined,
    );
    return h(PluginSlot, { name: 'card', payload: { userId }, fallback: h('i', null, 'loading') });
  }
  const tree = () => h(BitaKitRuntimeProvider, { config }, h(Outlet));
  const html = renderToString(tree());
  assert.equal(html.replace(/<!--.*?-->/g, ''), '<i>loading</i>', 'the server sends the fallback');
  assert.deepEqual(asked, [], 'the schema is not asked on the server');
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  const errors = [];
  let root;
  try {
    await act(async () => {
      root = hydrateRoot(container, tree(), {
        onRecoverableError: (error) => errors.push(error),
        onUncaughtError: (error) => errors.push(error),
      });
    });
    await act(tick);
    assert.deepEqual(errors, [], 'hydration finds the HTML it expects and nothing fails');
    assert.equal(container.textContent, 'ada', 'the contribution follows right after hydration');
    assert.ok(asked.length > 0 && asked.every((userId) => userId === 'ada'), JSON.stringify(asked));
  } finally {
    await act(async () => root?.unmount());
    container.remove();
  }
});

test('a payload that an effect of the same render completes shows the fallback and then the contribution, never the failure', async () => {
  const asked = [];
  const config = {
    slots: {
      card: defineSlot({
        accepts: 'component',
        payload: {
          parse(value) {
            asked.push(value.userId);
            if (typeof value.userId !== 'string') throw new Error('A person is required.');
            return value;
          },
        },
      }),
    },
    ui: {
      slots: [
        {
          slot: 'card',
          component: ({ payload }) => {
            shown.push(payload.userId);
            return h('b', null, payload.userId);
          },
        },
      ],
    },
  };
  // What is drawn, in order: the fallback, or the person the contribution was given.
  const shown = [];
  function Loading() {
    shown.push('fallback');
    return h('i', null, 'loading');
  }
  const failures = [];
  class Boundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch(error) {
      failures.push(error.message);
    }
    render() {
      return this.state.failed ? h('u', null, 'failed') : this.props.children;
    }
  }
  function Outlet({ person }) {
    // Like a page reached inside the app: the person is known only after the first render.
    const [userId, setUserId] = useState();
    useEffect(() => setUserId(person), [person]);
    return h(PluginSlot, { name: 'card', payload: { userId }, fallback: h(Loading) });
  }
  const tree = (person) =>
    h(BitaKitRuntimeProvider, { config }, h(Boundary, null, h(Outlet, { person })));
  const view = await mount(tree('ada'));
  try {
    await act(tick);
    assert.deepEqual(failures, [], 'the payload of the first render is not reported as a failure');
    assert.equal(view.container.textContent, 'ada');
    assert.deepEqual([...new Set(asked)], [undefined, 'ada']);
    // Drawn on the way: the fallback, then the contribution with the person, and nothing else.
    assert.deepEqual([...new Set(shown)], ['fallback', 'ada']);
  } finally {
    await view.unmount();
  }
  // A payload that stays incomplete is still reported, one commit later.
  shown.length = 0;
  const { value: stays, errors } = await silenced(async () => {
    const stuck = await mount(tree(undefined));
    await act(tick);
    const text = stuck.container.textContent;
    await stuck.unmount();
    return text;
  });
  assert.equal(stays, 'failed');
  assert.deepEqual(failures, ['A person is required.']);
  assert.deepEqual([...new Set(shown)], ['fallback'], 'its contribution is never drawn');
  assert.ok(errors.length > 0);
});

test('a payload completed through a promise that has already resolved is in time: the fallback, then the contribution, never the failure', async () => {
  const cached = Promise.resolve('ada');
  // How an effect may complete the payload without waiting for anything outside.
  const ways = {
    'promise.then': (done) => void cached.then(done),
    queueMicrotask: (done) => queueMicrotask(() => done('ada')),
    'await of a cached value': (done) => void (async () => done(await cached))(),
    'await of an async function': (done) => void (async () => done(await (async () => 'ada')()))(),
  };
  const schemas = {
    parse: {
      parse(value) {
        if (typeof value.userId !== 'string') throw new Error('A person is required.');
        return value;
      },
    },
    standard: {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (value) =>
          typeof value.userId === 'string'
            ? { value }
            : { issues: [{ message: 'A person is required.' }] },
      },
    },
  };
  for (const [kind, schema] of Object.entries(schemas))
    for (const [way, complete] of Object.entries(ways)) {
      const config = {
        slots: { card: defineSlot({ accepts: 'component', payload: schema }) },
        ui: { slots: [{ slot: 'card', component: ({ payload }) => h('b', null, payload.userId) }] },
      };
      const failures = [];
      class Boundary extends Component {
        state = { failed: false };
        static getDerivedStateFromError() {
          return { failed: true };
        }
        componentDidCatch(error) {
          failures.push(error.message);
        }
        render() {
          return this.state.failed ? h('u', null, 'failed') : this.props.children;
        }
      }
      function Outlet() {
        const [userId, setUserId] = useState();
        useEffect(() => complete(setUserId), []);
        return h(PluginSlot, {
          name: 'card',
          payload: { userId },
          fallback: h('i', null, 'loading'),
        });
      }
      const { value: text } = await silenced(async () => {
        const view = await mount(
          h(BitaKitRuntimeProvider, { config }, h(Boundary, null, h(Outlet))),
        );
        await act(tick);
        const shown = view.container.textContent;
        await view.unmount();
        return shown;
      });
      assert.deepEqual([failures, text], [[], 'ada'], `${kind} schema, completed by ${way}`);
    }
});

test('a failure reported for an earlier payload is not shown when the same value comes back and an effect completes it again', async () => {
  const config = {
    slots: {
      card: defineSlot({
        accepts: 'component',
        payload: {
          parse(value) {
            if (!value) throw new Error('An account is required.');
            return value;
          },
        },
      }),
    },
    ui: {
      slots: [
        {
          slot: 'card',
          component: ({ payload }) => {
            drawn.push(payload.id);
            return h('b', null, payload.id);
          },
        },
      ],
    },
  };
  // What is drawn, in order: the fallback, or the account the contribution was given.
  const drawn = [];
  function Loading() {
    drawn.push('fallback');
    return h('i', null, 'loading');
  }
  const failures = [];
  class Boundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch(error) {
      failures.push(error.message);
    }
    render() {
      return this.state.failed ? h('u', null, 'failed') : this.props.children;
    }
  }
  let next = 0,
    clear,
    fill = true;
  function Outlet() {
    // A bare value as the payload: `undefined` is the very same value each time it comes back.
    const [account, setAccount] = useState();
    clear = () => setAccount(undefined);
    useEffect(() => {
      if (!account && fill) setAccount({ id: `account-${++next}` });
    }, [account]);
    return h(PluginSlot, { name: 'card', payload: account, fallback: h(Loading) });
  }
  const view = await mount(h(BitaKitRuntimeProvider, { config }, h(Boundary, null, h(Outlet))));
  try {
    await act(tick);
    const texts = [view.container.textContent];
    // Switching the account empties the payload and the same effect fills it again, twice: the
    // failure stored for the first `undefined` belongs to that check alone.
    for (let round = 0; round < 2; round++) {
      await act(async () => clear());
      await act(tick);
      texts.push(view.container.textContent);
    }
    assert.deepEqual(failures, [], 'no failure of an earlier payload is shown');
    assert.deepEqual(texts, ['account-1', 'account-2', 'account-3']);
    // In between the outlet shows its fallback for the one commit without a payload that passes;
    // the contribution is given checked payloads only.
    assert.deepEqual(
      drawn.filter((entry, at) => entry !== drawn[at - 1]),
      ['fallback', 'account-1', 'fallback', 'account-2', 'fallback', 'account-3'],
    );
    // The same value that nothing completes is still reported, one commit later.
    fill = false;
    const { errors } = await silenced(async () => {
      await act(async () => clear());
      await act(tick);
    });
    assert.equal(view.container.textContent, 'failed');
    assert.deepEqual(failures, ['An account is required.']);
    assert.ok(errors.length > 0);
  } finally {
    await view.unmount();
  }
});

test('checking the payload adds no render when a component without a payload schema is hydrated; with a schema it renders again to check', async () => {
  const { renderToString } = await import('react-dom/server');
  const { hydrateRoot } = await import('react-dom/client');
  const { useSlotPayload } = await import('../dist/hooks/use-slot-payload.js');
  const payload = { page: 'home' };
  for (const [schema, expected] of [
    [undefined, 1],
    [{ parse: (value) => value }, 2],
  ]) {
    let renders = 0,
      answer;
    function Outlet() {
      renders++;
      answer = useSlotPayload(schema, payload);
      return h('b', null, answer.pending ? 'pending' : answer.value.page);
    }
    const html = renderToString(h(Outlet));
    assert.equal(html, schema ? '<b>pending</b>' : '<b>home</b>');
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors = [];
    let root;
    try {
      renders = 0;
      await act(async () => {
        root = hydrateRoot(container, h(Outlet), {
          onRecoverableError: (error) => errors.push(error),
        });
      });
      await act(tick);
      assert.deepEqual(errors, []);
      assert.equal(container.textContent, 'home');
      assert.equal(renders, expected, schema ? 'with a schema' : 'without a schema');
    } finally {
      await act(async () => root?.unmount());
      container.remove();
    }
  }
});

test('a payload schema that answers later is asked once per payload, not again while rendering', async () => {
  const asked = [];
  const schema = {
    '~standard': {
      validate: async (input) => {
        asked.push(input.page);
        return { value: input };
      },
    },
  };
  const config = {
    slots: { footer: defineSlot({ accepts: 'component', payload: schema }) },
    ui: { slots: [{ slot: 'footer', component: ({ payload }) => h('b', null, payload.page) }] },
  };
  function Probe({ page }) {
    return h(PluginSlot, { name: 'footer', payload: { page } });
  }
  const tree = (page) => h(BitaKitRuntimeProvider, { config }, h(Probe, { page }));
  const view = await mount(tree('first'));
  try {
    await act(tick);
    assert.equal(view.container.textContent, 'first');
    // The first payload finds out that this schema answers later, which costs one more call.
    asked.length = 0;
    await view.render(tree('second'));
    await act(tick);
    await view.render(tree('third'));
    await act(tick);
    assert.equal(view.container.textContent, 'third');
    assert.deepEqual(asked, ['second', 'third']);
  } finally {
    await view.unmount();
  }
});
