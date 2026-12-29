import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { defineDatabase } from '@bitakit/data/server';
import jobsPlugin from '@bitakit/jobs/server';
import { z } from 'zod';
import {
  bindingFromText,
  builtIn,
  defineWorkflowStep,
  workflowLimits,
  workflowSources,
} from '../dist/index.js';
import workflowsServer from '../dist/server.js';

// Whatever stops a run – the server, values that cannot be read, a database that is away for a
// moment, a step over its time, a person – it goes on with its next try or ends, and so do the
// runs of the reusable flows inside its steps: none stays open. A step that was cut off runs
// again, unless it must not happen twice.

const here = dirname(fileURLToPath(import.meta.url));
const alice = Object.freeze({
  requestId: 'test',
  signal: new AbortController().signal,
  user: { id: 'alice', name: 'alice' },
  organization: { id: 'studio' },
  member: null,
});
const block = (id, definition, values = {}) => ({
  id,
  definition,
  values,
  position: { x: 0, y: 0 },
});
const link = (source, target) => ({ id: `${source}-${target}`, source, target });
const bound = (values) =>
  Object.fromEntries(Object.entries(values).map(([key, text]) => [key, bindingFromText(text)]));

test('a run that was interrupted goes on or ends', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-workflows-interrupted-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'interrupted-runs-test',
        type: 'module',
        bitakit: { id: 'workflows', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    for (const [from, name] of [
      ['../src/server/models/workflows.zmodel', 'workflows.zmodel'],
      ['../../jobs/src/server/models/job.zmodel', 'job.zmodel'],
    ])
      await cp(resolve(here, from), join(root, 'src/server/models', name));
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');

    /** How many times the app's own values cannot be read, per workflow. */
    const unreadable = new Map();
    /** While set, says for each statement on the workflow tables whether the database answers. */
    let answers;
    /** While set, what a new run waits for before it is written. */
    let slowly;
    const away = {
      id: 'away',
      onQuery: async ({ model, operation, args, proceed }) => {
        if (answers && model !== 'Job' && !answers()) throw new Error('The database is away.');
        if (slowly && model === 'WorkflowRun' && operation === 'create') await slowly();
        return proceed(args);
      },
    };
    const server = workflowsServer();
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') }), {
              plugins: [away],
            }),
            sources: defineService(
              () => ({
                read: ({ workflowId }) => {
                  const left = unreadable.get(workflowId) ?? 0;
                  if (!left) return { variables: { currency: 'EUR' } };
                  unreadable.set(workflowId, left - 1);
                  throw new Error('The settings did not answer.');
                },
              }),
              { provides: workflowSources },
            ),
          },
        }),
        jobsPlugin(),
        definePlugin({
          id: 'workflows',
          events: server.events,
          services: server.services,
          installs: server.installs,
          contributions: server.contributions,
        }),
      ],
      configOverrides: { jobs: { timer: false, leaseMs: 1_200 } },
    });
    dispose = runtime.mount();
    await runtime.ready;
    const engine = runtime.services.workflows.engine;
    const queue = runtime.services.jobs.queue;
    const data = runtime.services.host.database;
    const announced = [];
    runtime.events.on('workflows.finished', (event) => void announced.push(event.data.runId));

    // The test runs the jobs itself, one try at a time.
    queue.kick = async () => 0;
    /** The wait before the next try is over: what failed is tried again. */
    const again = async (tries = 1) => {
      for (let round = 0; round < tries; round++) {
        await data.trusted.job.updateMany({
          where: { status: 'pending' },
          data: { nextAttemptAt: new Date(Date.now() - 1000) },
        });
        await queue.drain();
      }
    };
    /** The runs of a workflow as their history shows them, each step with its status and tries. */
    const history = async (workflowId) =>
      (
        await data.trusted.workflowRun.findMany({
          where: { workflowId },
          orderBy: { createdAt: 'asc' },
          include: { steps: true },
        })
      ).map((run) => ({
        id: run.id,
        status: run.status,
        error: run.error,
        ended: run.finishedAt !== null,
        steps: Object.fromEntries(
          run.steps.map((step) => [step.block, [step.status, step.attempts]]),
        ),
        reasons: run.steps.map((step) => step.error).filter(Boolean),
      }));
    const statuses = async (workflowId) => (await history(workflowId)).map((run) => run.status);
    const open = async () => [
      await data.trusted.workflowRun.count({ where: { finishedAt: null } }),
      await data.trusted.workflowStep.count({ where: { status: 'running' } }),
    ];
    /**
     * `work` again and again, each time with the next of its statements failing once; `check` sees
     * what became of it after two more tries. Answers how many statements it has.
     */
    const eachStatementFails = async (prepare, work, check) => {
      for (let failing = 1; ; failing++) {
        const given = await prepare();
        let count = 0;
        answers = () => ++count !== failing;
        const problem = await work(given).then(
          () => undefined,
          (error) => error,
        );
        answers = undefined;
        if (count < failing) return count;
        await again(2);
        await check(given, `statement ${failing}`, problem);
        assert.deepEqual(await open(), [0, 0], `statement ${failing} left something open`);
      }
    };

    // Steps with an effect: each value they got, once per time they ran.
    const effects = [];
    let afterEffect;
    for (const [id, once] of [
      ['test.save', false],
      ['test.save-once', true],
    ])
      engine.addStep(
        id,
        defineWorkflowStep({
          label: 'Save',
          settings: z.object({ value: z.union([z.string(), z.number()]) }),
          once,
          run: ({ settings, key }) => {
            effects.push(settings.value);
            afterEffect?.(key);
            return { output: { value: settings.value } };
          },
        }),
        'test',
      );

    let made = 0;
    /** A published reusable flow with these steps in a row. */
    const flow = async (steps) => {
      const created = await engine.create(alice, {
        name: `Flow ${++made}`,
        graph: {
          kind: 'component',
          inputs: ['value'],
          blocks: steps,
          links: steps.slice(1).map((step, index) => link(steps[index].id, step.id)),
        },
      });
      const live = await engine.publish(alice, {
        id: created.id,
        expectedVersion: created.version,
      });
      return { id: created.id, revision: live.publishedRevision };
    };
    const call = (component, value = '{{value}}') =>
      block('call', builtIn.call, { component, bindings: bound({ value }) });
    const save = (value = '{{input.value}} {{variables.currency}}', definition = 'test.save') =>
      block('save', definition, { value: '', inputBindings: bound({ value }) });
    /** Starts a new workflow with this step after its start; its run waits for its first try. */
    const write = async (step, input) => {
      const created = await engine.create(alice, {
        name: `Caller ${++made}`,
        graph: { blocks: [block('start', builtIn.manual), step], links: [link('start', step.id)] },
      });
      await engine.publish(alice, { id: created.id, expectedVersion: created.version });
      const run = await engine.start(alice, { id: created.id, data: input });
      return { id: created.id, runId: run.id };
    };
    /** The same after its first try. */
    const start = async (step, input) => {
      const written = await write(step, input);
      await queue.drain();
      return written;
    };

    const pause = (ms) => new Promise((done) => setTimeout(done, ms));
    const never = new AbortController().signal;
    /** A run's first try: the server stops right after its step did its work, before it says so. */
    const cutOff = async (step, input) => {
      const written = await write(step, input);
      const server = new AbortController();
      const keys = [];
      afterEffect = (key) => {
        keys.push(key);
        if (server.signal.aborted) return;
        server.abort();
        throw server.signal.reason;
      };
      await assert.rejects(engine.execute('studio', written.runId, server.signal, false));
      return { ...written, keys };
    };

    // A case that fails leaves nothing for the next one to run.
    t.afterEach(async () => {
      unreadable.clear();
      afterEffect = undefined;
      effects.length = 0;
      await data.trusted.job.deleteMany({});
    });

    await t.test('a step the server stopped in runs again, with the same key', async () => {
      const caller = await cutOff(save('{{value}}'), { value: 1 });
      assert.deepEqual((await history(caller.id))[0].steps.save, ['running', 1]);
      await again();
      const [run] = await history(caller.id);
      assert.deepEqual([run.status, run.steps.save], ['succeeded', ['succeeded', 2]]);
      assert.deepEqual(effects, [1, 1]);
      assert.equal(caller.keys.length, 2);
      assert.equal(new Set(caller.keys).size, 1);
    });

    await t.test('one that must not happen twice ends the run and says so', async () => {
      const once = save('{{value}}', 'test.save-once');
      const caller = await cutOff(once, { value: 1 });
      await again(2);
      const [run] = await history(caller.id);
      assert.deepEqual([run.status, run.ended], ['failed', true]);
      assert.match(run.error, /^Save: The server stopped in the middle of it, so it may be done/);
      assert.deepEqual(run.steps.save, ['failed', 1], 'no second try is counted');
      assert.deepEqual(effects.splice(0), [1]);
      // In a test run it only shows what it would do, so it runs again like any other.
      const tried = await write(once, { value: 2 });
      await data.trusted.workflowRun.updateMany({
        where: { id: tried.runId },
        data: { mode: 'test', status: 'running' },
      });
      await data.trusted.workflowStep.create({
        data: {
          ownerId: 'studio',
          runId: tried.runId,
          block: 'save',
          definition: 'x',
          status: 'running',
        },
      });
      await queue.drain();
      assert.deepEqual(await statuses(tried.id), ['succeeded']);
      assert.deepEqual(effects, [2]);
    });

    await t.test('for each item, a step that must not happen twice stops the run', async () => {
      const component = await flow([save('{{loop.item}}', 'test.save-once')]);
      const each = block('each', builtIn.forEach, {
        items: bindingFromText('{{values}}'),
        component,
        bindings: bound({ value: '{{loop.item}}' }),
      });
      const written = await write(each, { values: ['a', 'b', 'c'] });
      const server = new AbortController();
      afterEffect = () => {
        if (effects.at(-1) !== 'b') return;
        server.abort();
        throw server.signal.reason;
      };
      await assert.rejects(engine.execute('studio', written.runId, server.signal, false));
      await again(2);
      assert.deepEqual(await statuses(written.id), ['failed']);
      assert.deepEqual(await statuses(component.id), ['succeeded', 'failed']);
      assert.deepEqual(effects, ['a', 'b']);
    });

    await t.test('a run that takes longer than a worker holds a job runs once', async () => {
      engine.addStep(
        'test.slow',
        defineWorkflowStep({
          label: 'Slow',
          run: async () => {
            effects.push('slow');
            await pause(1_700);
          },
        }),
        'test',
      );
      const caller = await write(block('slow', 'test.slow'), {});
      let over = false;
      const first = queue.drain().finally(() => (over = true));
      let second = 0;
      while (!over) {
        await pause(100);
        second += await queue.drain();
      }
      assert.deepEqual([await first, second], [1, 0], 'nobody else took it');
      const [run] = await history(caller.id);
      assert.deepEqual([run.status, run.steps.slow], ['succeeded', ['succeeded', 1]]);
      assert.deepEqual(effects, ['slow']);
    });

    await t.test('a worker that stood still leaves the run to the one that goes on', async () => {
      for (const fails of [false, true]) {
        engine.addStep(
          `test.late-${fails}`,
          defineWorkflowStep({
            label: 'Late',
            run: async () => {
              await pause(150);
              if (fails) throw new Error('Too late.');
            },
          }),
          'test',
        );
        const caller = await write(block('late', `test.late-${fails}`), {});
        const first = engine.execute('studio', caller.runId, never, false);
        first.catch(() => undefined);
        const where = { runId: caller.runId, block: 'late' };
        while (
          !(await data.trusted.workflowStep.updateMany({ where, data: { attempts: 2 } })).count
        )
          await pause(10);
        await assert.rejects(first, /another worker goes on with it/);
        const [run] = await history(caller.id);
        assert.deepEqual([run.status, run.steps.late], ['running', ['running', 2]]);
        await again();
        const [ended] = await history(caller.id);
        assert.equal(ended.status, fails ? 'failed' : 'succeeded');
        assert.deepEqual(ended.steps.late, [ended.status, 3]);
      }
    });

    await t.test('values that could not be read once: both go on, nothing runs twice', async () => {
      const component = await flow([save()]);
      unreadable.set(component.id, 1);
      const caller = await start(call(component), { value: 1 });
      assert.deepEqual(await statuses(caller.id), ['running'], 'the caller waits for its next try');
      const [waiting] = await history(component.id);
      assert.equal(waiting.status, 'running');
      assert.deepEqual(effects.splice(0), [], 'nothing ran with values that are missing');
      await again();
      assert.deepEqual(await statuses(caller.id), ['succeeded']);
      const runs = await history(component.id);
      assert.deepEqual(
        runs.map((run) => [run.id, run.status, run.ended]),
        [[waiting.id, 'succeeded', true]],
        'the same run went on',
      );
      assert.deepEqual(effects.splice(0), ['1 EUR']);
    });

    await t.test('values that can never be read: both end as failed, with the reason', async () => {
      const component = await flow([save()]);
      unreadable.set(component.id, 100);
      const caller = await start(call(component), { value: 1 });
      await again(8);
      const [run] = await history(caller.id);
      assert.equal(run.status, 'failed');
      assert.deepEqual(run.steps.call, ['failed', 5], 'five tries, like any run');
      assert.deepEqual(run.reasons, ['The settings did not answer.']);
      const runs = await history(component.id);
      assert.deepEqual(
        runs.map((item) => [item.status, item.ended]),
        [['failed', true]],
      );
      assert.deepEqual(effects.splice(0), []);
      assert.deepEqual(
        announced.filter((id) => [run.id, runs[0].id].includes(id)),
        [run.id],
        'only the run of its own is announced, once',
      );
    });

    await t.test('a flow inside a flow: all three go on, and all three end', async () => {
      const inner = await flow([save()]);
      const outer = await flow([call(inner, '{{input.value}}')]);
      unreadable.set(inner.id, 1);
      const caller = await start(call(outer), { value: 2 });
      await again();
      for (const id of [caller.id, outer.id, inner.id])
        assert.deepEqual(await statuses(id), ['succeeded']);
      assert.deepEqual(effects.splice(0), ['2 EUR']);
      unreadable.set(inner.id, 100);
      const second = await start(call(outer), { value: 3 });
      await again(8);
      assert.deepEqual(await statuses(second.id), ['failed']);
      for (const id of [outer.id, inner.id])
        assert.deepEqual(await statuses(id), ['succeeded', 'failed']);
      assert.deepEqual(effects.splice(0), []);
    });

    await t.test('for each item: the next try goes on at the item that stopped', async () => {
      const component = await flow([save('{{loop.item}}')]);
      const each = block('each', builtIn.forEach, {
        items: bindingFromText('{{values}}'),
        component,
        bindings: bound({ value: '{{loop.item}}' }),
      });
      // Once the first item is saved, the next one's values cannot be read.
      afterEffect = () => {
        unreadable.set(component.id, 1);
        afterEffect = undefined;
      };
      const caller = await start(each, { values: ['a', 'b', 'c'] });
      assert.deepEqual(effects.splice(0), ['a']);
      await again();
      assert.deepEqual(await statuses(caller.id), ['succeeded']);
      assert.deepEqual(await statuses(component.id), ['succeeded', 'succeeded', 'succeeded']);
      assert.deepEqual(effects.splice(0), ['b', 'c'], 'the first item did not run again');
    });

    await t.test('stopped by a person between two tries: the flow stops too', async () => {
      const component = await flow([save()]);
      unreadable.set(component.id, 1);
      const caller = await start(call(component), { value: 1 });
      const stopped = await engine.cancel(alice, caller.runId);
      assert.equal(stopped.status, 'cancelled');
      const [run] = await history(component.id);
      assert.deepEqual([run.status, run.ended], ['cancelled', true]);
      await again(2);
      assert.deepEqual(await statuses(caller.id), ['cancelled']);
      assert.deepEqual(await statuses(component.id), ['cancelled']);
      assert.deepEqual(effects.splice(0), []);
    });

    await t.test('over its caller’s time, a flow ends and starts no further step', async () => {
      const time = workflowLimits.stepTime;
      workflowLimits.stepTime = 500;
      try {
        // One step stops when its time is over, one only ends then, one hears nothing of it and
        // ends later, still within a time of its own.
        const over = (signal) =>
          new Promise((done) => signal.addEventListener('abort', done, { once: true }));
        const after = (ms) => pause(ms).then(() => ({ output: {} }));
        engine.addStep(
          'test.first',
          defineWorkflowStep({ label: 'First', run: () => after(250) }),
          'test',
        );
        const slow = {
          'test.stops': async ({ signal }) => {
            await over(signal);
            throw signal.reason;
          },
          'test.ends': async ({ signal }) => {
            await over(signal);
            return { output: {} };
          },
          'test.deaf': () => after(450),
        };
        for (const [id, run] of Object.entries(slow)) {
          engine.addStep(id, defineWorkflowStep({ label: id, run }), 'test');
          const component = await flow([block('first', 'test.first'), block('slow', id), save()]);
          const caller = await start(call(component), { value: id });
          const [failed] = await history(caller.id);
          assert.equal(failed.status, 'failed', id);
          assert.deepEqual(failed.steps.call, ['failed', 1], `${id}: not tried again`);
          // What still ran in the background is over as well.
          await after(400);
          const [flowRun] = await history(component.id);
          assert.deepEqual([flowRun.status, flowRun.ended], ['failed', true], id);
          assert.deepEqual(Object.keys(flowRun.steps).sort(), ['first', 'slow'], `${id}: no more`);
          assert.deepEqual(effects.splice(0), []);
          // The step that took too long says so; one that ended in that moment may say it did.
          if (id === 'test.ends') continue;
          assert.deepEqual(flowRun.steps.slow, ['failed', 1], id);
          assert.equal(flowRun.reasons.length, 1, id);
        }
        // The flow's run is only written once its caller has ended.
        const component = await flow([save()]);
        const written = await write(call(component), { value: 1 });
        slowly = () => after(800);
        await queue.drain();
        assert.deepEqual(await statuses(written.id), ['failed']);
        assert.deepEqual(await statuses(component.id), []);
        await after(600);
        assert.deepEqual(await statuses(component.id), ['cancelled']);
        assert.deepEqual(effects.splice(0), []);
      } finally {
        workflowLimits.stepTime = time;
        slowly = undefined;
      }
    });

    await t.test('deleted while it waits for its next try: the flow stops', async () => {
      const component = await flow([save()]);
      unreadable.set(component.id, 1);
      const caller = await start(call(component), { value: 1 });
      const { version } = await engine.get(alice, caller.id);
      await engine.remove(alice, { id: caller.id, expectedVersion: version });
      assert.deepEqual(await statuses(component.id), ['cancelled']);
      await again(2);
      assert.deepEqual(effects.splice(0), []);
    });

    await t.test('the last try ends the run, also when the server stops during it', async () => {
      const component = await flow([save()]);
      unreadable.set(component.id, 1);
      const caller = await start(call(component), { value: 1 });
      await assert.rejects(engine.execute('studio', caller.runId, AbortSignal.abort(), true));
      assert.deepEqual(await statuses(caller.id), ['failed']);
      assert.deepEqual(await statuses(component.id), ['failed']);
      await again();
      assert.deepEqual(effects.splice(0), []);
    });

    await t.test('whichever statement the database does not answer, the run goes on', async () => {
      const inner = await flow([save()]);
      const outer = await flow([save(), call(inner, '{{input.value}}')]);
      const statements = await eachStatementFails(
        () => write(call(outer), { value: 4 }),
        () => queue.drain(),
        async (caller, which) => {
          const [run] = await history(caller.id);
          assert.equal(run.status, 'succeeded', `${which}: ${run.error}`);
          for (const id of [outer.id, inner.id])
            assert.equal((await history(id)).at(-1).status, 'succeeded', which);
          // A step whose end could not be written runs again, with the same values.
          const values = effects.splice(0);
          assert.ok(values.length >= 2 && values.every((value) => value === '4 EUR'), which);
        },
      );
      assert.ok(statements > 30, `only ${statements} statements were tried`);
      effects.splice(0);
    });

    await t.test(
      'whichever statement it does not answer, a step that must not happen twice happens once',
      async () => {
        const inner = await flow([save('{{input.value}}', 'test.save-once')]);
        const outer = await flow([
          save('first {{input.value}}', 'test.save-once'),
          call(inner, '{{input.value}}'),
        ]);
        const ends = { succeeded: 0, failed: 0 };
        await eachStatementFails(
          () => write(call(outer), { value: 5 }),
          () => queue.drain(),
          async (caller, which) => {
            const [run] = await history(caller.id);
            ends[run.status]++;
            const values = effects.splice(0);
            assert.equal(new Set(values).size, values.length, `${which}: ${values}`);
            if (run.status === 'succeeded') assert.deepEqual(values, ['first 5', 5], which);
            else assert.match(run.error, /may be done already/, which);
          },
        );
        // Two statements per such step leave it open whether it was done: the last one before it
        // and the one that says how it ended.
        assert.deepEqual([ends.failed, ends.succeeded > 20], [4, true]);

        // One that failed keeps its own reason, and is not tried again either.
        let tries = 0;
        engine.addStep(
          'test.refuse-once',
          defineWorkflowStep({
            label: 'Refuse',
            once: true,
            run: () => {
              tries++;
              throw new Error('Not today.');
            },
          }),
          'test',
        );
        const reasons = { own: 0, unknown: 0 };
        await eachStatementFails(
          () => write(block('refuse', 'test.refuse-once'), {}),
          () => queue.drain(),
          async (caller, which) => {
            const [run] = await history(caller.id);
            assert.equal(run.status, 'failed', which);
            assert.ok(tries <= 1, `${which}: ${tries} tries`);
            tries = 0;
            reasons[/Not today/.test(run.error) ? 'own' : 'unknown']++;
          },
        );
        assert.deepEqual([reasons.unknown, reasons.own > 5], [2, true]);
      },
    );

    await t.test(
      'whichever statement it does not answer, a failed or stopped run ends',
      async () => {
        engine.addStep(
          'test.refuse',
          defineWorkflowStep({
            label: 'Refuse',
            run: () => {
              throw new Error('Not today.');
            },
          }),
          'test',
        );
        const refusing = await flow([block('refuse', 'test.refuse')]);
        await eachStatementFails(
          () => write(call(refusing), { value: 1 }),
          () => queue.drain(),
          async (caller, which) => {
            const [run] = await history(caller.id);
            assert.equal(run.status, 'failed', which);
            assert.match(run.error, /Not today/, which);
          },
        );
        const component = await flow([save()]);
        await eachStatementFails(
          async () => {
            unreadable.set(component.id, 1);
            return start(call(component), { value: 1 });
          },
          (caller) => engine.cancel(alice, caller.runId),
          async (caller, which, problem) => {
            const [run] = await history(caller.id);
            // A stop that did not arrive leaves the run going; the person was told.
            assert.ok(run.status === 'cancelled' || (run.status === 'succeeded' && problem), which);
          },
        );
        effects.splice(0);
      },
    );

    await t.test('nothing is left open', async () => assert.deepEqual(await open(), [0, 0]));
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
