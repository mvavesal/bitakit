// Client runtime benchmark: how long an app with many plugins needs to start in the browser, and
// what a reader of the runtime inventory pays while it starts.
// `node bench/client-start.mjs` prints the numbers. Core's test suite counts the work behind them
// instead of timing it (tests/client-perf.test.mjs, tests/slot-refresh.test.mjs) and uses these
// functions for three coarse limits: a large app starts within seconds, a start through the
// runtime controller stays near the bare runtime's, and reading readiness or a slot costs the
// same in a large app. Run `npm run build` first.
import { pathToFileURL } from 'node:url';
import {
  createRuntime,
  createRuntimeController,
  defineAction,
  definePlugin,
  defineService,
  defineSlot,
  observeRuntimeInventory,
} from '../dist/core.js';

const now = () => process.hrtime.bigint();
const millis = (nanos) => Number(nanos) / 1e6;

/**
 * An app shaped like a real one: every plugin has a service, two slots of its own and
 * `actions` Actions; each Action sits in the shared navigation and in one of its plugin's slots.
 */
export function composition(plugins, actions = 6) {
  const list = [
    definePlugin({
      id: 'shell',
      slots: { navigation: defineSlot({ accepts: 'actions' }) },
    }),
  ];
  for (let index = 0; index < plugins; index++) {
    const id = `feature${index}`;
    const own = {};
    for (let action = 0; action < actions; action++)
      own[`open${action}`] = defineAction({
        title: `Open ${action}`,
        slots: ['shell.navigation', `${id}.${action % 2 ? 'menu' : 'tools'}`],
        execute() {},
      });
    list.push(
      definePlugin({
        id,
        metadata: { name: `Feature ${index}`, version: '1.0.0' },
        services: { state: defineService(({ store }) => ({ state: store({ count: 0 }) })) },
        slots: {
          tools: defineSlot({ accepts: 'actions' }),
          menu: defineSlot({ accepts: 'actions' }),
        },
        actions: own,
      }),
    );
  }
  return { plugins: list };
}

/** Milliseconds from mount to ready, the fastest of `runs`. */
export async function startTime(plugins, runs = 3, actions = 6) {
  let best = Infinity;
  for (let run = 0; run < runs; run++) {
    const runtime = createRuntime(composition(plugins, actions));
    const started = now();
    const stop = runtime.mount();
    await runtime.ready;
    best = Math.min(best, millis(now() - started));
    await stop();
  }
  return best;
}

/**
 * The same start through the runtime controller, the way a React app starts
 * (`BitaKitRuntimeProvider`): it publishes a snapshot of every plugin on each lifecycle change.
 */
export async function controllerStartTime(plugins, runs = 3, actions = 6) {
  let best = Infinity;
  for (let run = 0; run < runs; run++) {
    const controller = createRuntimeController(composition(plugins, actions), {});
    const started = now();
    const stop = controller.mount();
    await controller.ready;
    best = Math.min(best, millis(now() - started));
    await stop();
  }
  return best;
}

/**
 * The same start while something reads the runtime inventory after every change, as an app-wide
 * React reader does (`useRuntimeInventory`). Returns the milliseconds and the number of reads.
 */
export async function observedStartTime(plugins, runs = 3, actions = 6) {
  let best = { ms: Infinity, reads: 0 };
  for (let run = 0; run < runs; run++) {
    const runtime = createRuntime(composition(plugins, actions));
    const inventory = observeRuntimeInventory(runtime);
    let reads = 0;
    const release = inventory.subscribe(() => {
      reads++;
      inventory.get();
    });
    const started = now();
    const stop = runtime.mount();
    await runtime.ready;
    const ms = millis(now() - started);
    if (ms < best.ms) best = { ms, reads };
    release();
    await stop();
  }
  return best;
}

/** Microseconds of one `isReady(plugin)`, one slot read and one Action read in a started app. */
export async function lookups(plugins, calls = 20_000) {
  const runtime = createRuntime(composition(plugins));
  const stop = runtime.mount();
  await runtime.ready;
  try {
    const last = `feature${plugins - 1}`;
    let started = now();
    for (let call = 0; call < calls; call++) runtime.isReady(last);
    const ready = (millis(now() - started) * 1000) / calls;
    started = now();
    for (let call = 0; call < calls; call++) runtime.slots.get(`${last}.menu`);
    const slot = (millis(now() - started) * 1000) / calls;
    started = now();
    for (let call = 0; call < calls; call++) runtime.actions.get(`${last}.open0`);
    const action = (millis(now() - started) * 1000) / calls;
    return { ready, slot, action };
  } finally {
    await stop();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const plugins of [25, 50, 100, 200]) {
    const start = await startTime(plugins);
    const controlled = await controllerStartTime(plugins);
    const observed = await observedStartTime(plugins);
    const { ready, slot, action } = await lookups(plugins, 5000);
    console.log(
      `${String(plugins).padStart(4)} plugins: start ${start.toFixed(1)} ms, through the controller ${controlled.toFixed(1)} ms, with an inventory reader ${observed.ms.toFixed(1)} ms (${observed.reads} reads), isReady ${ready.toFixed(2)} µs, slot read ${slot.toFixed(2)} µs, Action read ${action.toFixed(2)} µs`,
    );
  }
}
