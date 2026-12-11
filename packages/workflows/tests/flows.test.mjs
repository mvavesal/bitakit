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
  defineWorkflowTrigger,
  nextSlot,
  scheduleSettings,
  workflowSources,
  workflowOwners,
} from '../dist/index.js';
import workflowsServer from '../dist/server.js';

// Tries, test runs, reusable flows (call and for-each), replays and the schedule's kinds.

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    organization: { id: organization },
    member: null,
  });
const at = { x: 0, y: 0 };
const block = (id, definition, values = {}) => ({ id, definition, values, position: at });
const link = (source, target, sourceHandle) => ({
  id: `${source}-${target}`,
  source,
  target,
  ...(sourceHandle ? { sourceHandle } : {}),
});
const bound = (values) =>
  Object.fromEntries(Object.entries(values).map(([key, text]) => [key, bindingFromText(text)]));

/** Owners the app pauses (`workflowOwners`). */
const pausedOwners = new Set();

test('the schedule takes a cron, a single moment and every N units, between a start and an end', () => {
  const settings = (values) => scheduleSettings.parse(values);
  assert.equal(
    scheduleSettings.safeParse({ timezone: 'UTC' }).success,
    false,
    'a cron needs its times',
  );
  assert.equal(
    scheduleSettings.safeParse({ kind: 'interval', timezone: 'UTC', start: '2026-01-01T09:00' })
      .success,
    false,
    'every … needs how often',
  );
  const from = new Date('2026-12-11T10:00:00Z');
  assert.equal(
    nextSlot(settings({ cron: '0 2 * * *', timezone: 'UTC' }), from).toISOString(),
    '2026-12-12T02:00:00.000Z',
  );
  assert.equal(
    nextSlot(
      settings({ kind: 'once', timezone: 'Europe/Berlin', start: '2026-12-24T09:00' }),
      from,
    ).toISOString(),
    '2026-12-24T08:00:00.000Z',
  );
  assert.equal(
    nextSlot(settings({ kind: 'once', timezone: 'UTC', start: '2026-01-01T09:00' }), from),
    null,
    'a moment in the past has no slot',
  );
  assert.equal(
    nextSlot(
      settings({
        kind: 'interval',
        every: 3,
        unit: 'hours',
        timezone: 'UTC',
        start: '2026-12-11T08:30',
      }),
      from,
    ).toISOString(),
    '2026-12-11T11:30:00.000Z',
  );
  assert.equal(
    nextSlot(
      settings({
        kind: 'interval',
        every: 1,
        unit: 'months',
        timezone: 'UTC',
        start: '2026-10-31T09:00',
        end: '2027-06-01T00:00',
      }),
      from,
    ).toISOString(),
    '2026-12-31T09:00:00.000Z',
    'a month without the 31st has no slot',
  );
});

test('tries, test runs, reusable flows, for-each and replays', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-workflows-flows-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'flows-test',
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
    const server = workflowsServer();
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
            sources: defineService(
              () => ({ read: ({ ownerId }) => ({ variables: { owner: ownerId } }) }),
              {
                provides: workflowSources,
              },
            ),
            owners: defineService(() => ({ paused: (ownerId) => pausedOwners.has(ownerId) }), {
              provides: workflowOwners,
            }),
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
      configOverrides: { jobs: { timer: false } },
    });
    dispose = runtime.mount();
    await runtime.ready;
    const engine = runtime.services.workflows.engine;
    const queue = runtime.services.jobs.queue;
    const data = runtime.services.host.database;
    const settle = async () => {
      for (let round = 0; round < 200; round++) {
        await queue.drain();
        const due = await data.trusted.job.count({
          where: { status: 'pending', nextAttemptAt: { lte: new Date() } },
        });
        if (!due) return;
        await new Promise((done) => setTimeout(done, 15));
      }
      throw new Error('The jobs did not settle.');
    };
    const ended = [];
    runtime.events.on('workflows.finished', (event) => void ended.push(event.data));

    // A step with an effect outside: a test shows what it would send, a live run sends it.
    const sent = [];
    engine.addStep(
      'test.send',
      defineWorkflowStep({
        label: 'Send',
        settings: z.object({ to: z.string().min(1) }),
        run: ({ settings, test, actorId }) => {
          if (test) return { output: { preview: true, to: settings.to, actorId } };
          sent.push(settings.to);
          return { output: { sent: settings.to, actorId } };
        },
      }),
      'test',
    );
    engine.addStep(
      'test.double',
      defineWorkflowStep({
        label: 'Double',
        settings: z.object({ value: z.number() }),
        run: ({ settings }) => ({ output: { value: settings.value * 2 } }),
      }),
      'test',
    );
    engine.addStep(
      'test.fail',
      defineWorkflowStep({
        label: 'Fail',
        settings: z.object({ value: z.number() }),
        run: ({ settings }) => {
          if (settings.value === 3) throw new Error('Three is not allowed.');
          return { output: { value: settings.value } };
        },
      }),
      'test',
    );

    const alice = request('alice', 'studio');
    const bob = request('bob', 'studio');

    // A reusable flow: no trigger, one first step, named inputs; its runs live inside callers.
    const double = await engine.create(alice, { name: 'Double it', trigger: builtIn.manual });
    let doubleView = await engine.save(alice, {
      id: double.id,
      expectedVersion: double.version,
      graph: {
        kind: 'component',
        inputs: ['amount'],
        blocks: [block('start', builtIn.manual), block('double', 'test.double')],
        links: [link('start', 'double')],
      },
    });
    await assert.rejects(
      engine.publish(alice, { id: double.id, expectedVersion: doubleView.version }),
      (error) =>
        error.reason === 'WORKFLOW_NOT_READY' &&
        error.issues.some((issue) => /not a trigger/.test(issue.message)),
      'a reusable flow has no trigger',
    );
    doubleView = await engine.save(alice, {
      id: double.id,
      expectedVersion: doubleView.version,
      graph: {
        kind: 'component',
        inputs: ['amount'],
        blocks: [
          block('double', 'test.double', {
            value: 0,
            inputBindings: bound({ value: '{{input.amount}}' }),
          }),
        ],
        links: [],
      },
    });
    assert.equal(doubleView.kind, 'component');
    // Tried on its own: the values of its inputs are its data.
    const tried = await engine.try(alice, { id: double.id, data: { amount: 4 } });
    assert.equal(tried.mode, 'test');
    await settle();
    let details = await engine.run(alice, tried.id);
    assert.equal(details.status, 'succeeded', details.error ?? '');
    assert.deepEqual(details.steps.at(-1).output, { value: 8 });
    doubleView = await engine.publish(alice, {
      id: double.id,
      expectedVersion: doubleView.version,
    });
    const firstRevision = doubleView.publishedRevision;
    assert.deepEqual(
      (await engine.versions(alice, { id: double.id })).map((version) => [
        version.revision,
        version.publishedById,
      ]),
      [[firstRevision, 'alice']],
    );

    // A workflow that calls it, then sends: tried, it only shows the send, acting for who tried.
    const order = await engine.create(alice, { name: 'Order', trigger: builtIn.manual });
    const reference = { id: double.id, revision: firstRevision };
    let orderView = await engine.save(alice, {
      id: order.id,
      expectedVersion: order.version,
      graph: {
        blocks: [
          block('start', builtIn.manual),
          block('call', builtIn.call, {
            component: reference,
            bindings: bound({ amount: '{{price}}' }),
          }),
          block('send', 'test.send', {
            to: '',
            inputBindings: bound({ to: 'shop-{{steps.call.result.value}}' }),
          }),
        ],
        links: [link('start', 'call'), link('call', 'send')],
      },
    });
    const orderTry = await engine.try(bob, { id: order.id, data: { price: 21 } });
    await settle();
    details = await engine.run(alice, orderTry.id);
    assert.equal(details.status, 'succeeded', details.error ?? '');
    assert.equal(details.actorId, 'bob');
    const call = details.steps.find((step) => step.block === 'call');
    assert.equal(call.output.result.value, 42);
    assert.deepEqual(details.steps.find((step) => step.block === 'send').output, {
      preview: true,
      to: 'shop-42',
      actorId: 'bob',
    });
    assert.equal(sent.length, 0, 'a try sends nothing');
    assert.equal(
      details.graph.blocks.find((item) => item.id === 'call').values.componentSnapshot.kind,
      'component',
      'the run pinned the flow',
    );
    const child = await engine.run(alice, call.output.runId);
    assert.equal(child.parentId, orderTry.id);
    assert.equal(child.workflowId, double.id);
    assert.equal(child.mode, 'test');

    // Published live, a start by hand sends, acting for the person who started it.
    orderView = await engine.publish(alice, { id: order.id, expectedVersion: orderView.version });
    const live = await engine.start(bob, { id: order.id, data: { price: 21 } });
    assert.equal(live.mode, 'live');
    await settle();
    const liveDetails = await engine.run(alice, live.id);
    assert.equal(liveDetails.status, 'succeeded', liveDetails.error ?? '');
    assert.deepEqual(sent, ['shop-42'], 'a live run sends');

    // The flow changes: a use that follows the latest published version takes it at the next run.
    doubleView = await engine.save(alice, {
      id: double.id,
      expectedVersion: doubleView.version,
      graph: {
        kind: 'component',
        inputs: ['amount'],
        blocks: [
          block('double', 'test.double', {
            value: 0,
            inputBindings: bound({ value: '{{input.amount}}' }),
          }),
          block('again', 'test.double', {
            value: 0,
            inputBindings: bound({ value: '{{steps.double.value}}' }),
          }),
        ],
        links: [link('double', 'again')],
      },
    });
    doubleView = await engine.publish(alice, {
      id: double.id,
      expectedVersion: doubleView.version,
    });
    const second = await engine.try(alice, { id: order.id, data: { price: 21 } });
    await settle();
    details = await engine.run(alice, second.id);
    assert.equal(details.status, 'succeeded', details.error ?? '');
    assert.equal(details.steps.find((step) => step.block === 'call').output.result.value, 84);
    // A use that stays on a version keeps it.
    orderView = await engine.get(alice, order.id);
    const graph = structuredClone(orderView.graph);
    graph.blocks.find((item) => item.id === 'call').values.component = {
      ...reference,
      latest: false,
    };
    orderView = await engine.save(alice, {
      id: order.id,
      expectedVersion: orderView.version,
      graph,
    });
    const pinnedTry = await engine.try(alice, { id: order.id, data: { price: 21 } });
    await settle();
    details = await engine.run(alice, pinnedTry.id);
    assert.equal(details.status, 'succeeded', details.error ?? '');
    assert.equal(details.steps.find((step) => step.block === 'call').output.result.value, 42);
    assert.deepEqual(
      (await engine.uses(alice, { id: double.id })).map((use) => [use.name, use.published]),
      [
        ['Order', false],
        ['Order', true],
      ],
    );
    await assert.rejects(
      engine.remove(alice, { id: double.id, expectedVersion: doubleView.version }),
      (error) => error.reason === 'WORKFLOW_IN_USE',
      'a reusable flow a published workflow runs stays',
    );

    // For each item: the flow runs per item and stops at the first that fails.
    const check = await engine.create(alice, { name: 'Check one', trigger: builtIn.manual });
    let checkView = await engine.save(alice, {
      id: check.id,
      expectedVersion: check.version,
      graph: {
        kind: 'component',
        inputs: ['value'],
        blocks: [
          block('fail', 'test.fail', {
            value: 0,
            inputBindings: bound({ value: '{{input.value}}' }),
          }),
        ],
        links: [],
      },
    });
    checkView = await engine.publish(alice, { id: check.id, expectedVersion: checkView.version });
    const batch = await engine.create(alice, { name: 'Batch', trigger: builtIn.manual });
    await engine.save(alice, {
      id: batch.id,
      expectedVersion: batch.version,
      graph: {
        blocks: [
          block('start', builtIn.manual),
          block('each', builtIn.forEach, {
            items: bindingFromText('{{values}}'),
            component: { id: check.id, revision: checkView.publishedRevision },
            bindings: bound({ value: '{{loop.item}}' }),
          }),
        ],
        links: [link('start', 'each')],
      },
    });
    const good = await engine.try(alice, { id: batch.id, data: { values: [1, 2] } });
    await settle();
    details = await engine.run(alice, good.id);
    assert.equal(details.status, 'succeeded', details.error ?? '');
    const each = details.steps.find((step) => step.block === 'each').output;
    assert.deepEqual(
      [each.count, each.completedCount, each.results],
      [2, 2, [{ value: 1 }, { value: 2 }]],
    );
    const bad = await engine.try(alice, { id: batch.id, data: { values: [1, 3, 5] } });
    await settle();
    details = await engine.run(alice, bad.id);
    assert.equal(details.status, 'failed');
    assert.match(details.error, /Item 2 failed: .*Three is not allowed/);

    // A replay runs the same steps with the same data again, as a test.
    const replay = await engine.replay(alice, { runId: live.id });
    assert.equal(replay.mode, 'test');
    assert.equal(replay.replayOfId, live.id);
    await settle();
    details = await engine.run(alice, replay.id);
    assert.equal(details.status, 'succeeded');
    assert.equal(sent.length, 1, 'a replay sends nothing');
    await assert.rejects(
      engine.replay(alice, { runId: call.output.runId }),
      /Replay the run that called/,
    );

    // A workflow published to run as a test: its starts are tests.
    const dry = await engine.create(alice, { name: 'Dry', trigger: builtIn.manual });
    let dryView = await engine.save(alice, {
      id: dry.id,
      expectedVersion: dry.version,
      graph: {
        executionMode: 'test',
        blocks: [block('start', builtIn.manual), block('send', 'test.send', { to: 'nobody' })],
        links: [link('start', 'send')],
      },
    });
    dryView = await engine.publish(alice, { id: dry.id, expectedVersion: dryView.version });
    const dryRun = await engine.start(alice, { id: dry.id });
    assert.equal(dryRun.mode, 'test');
    await settle();
    assert.equal(sent.length, 1);

    // Each run of its own that ended was announced; a reusable flow's runs were not.
    const announced = ended.map((event) => [event.name, event.status, event.mode]);
    assert.ok(announced.some(([name, status]) => name === 'Batch' && status === 'failed'));
    assert.ok(announced.some(([name, , mode]) => name === 'Order' && mode === 'live'));
    assert.ok(
      !ended.some((event) => event.runId === call.output.runId),
      'a reusable flow’s run inside a step is its caller’s',
    );

    // Another owner reaches none of these workflows or runs: the request's rule decides.
    const stranger = request('carol', 'other-studio');
    await assert.rejects(engine.get(stranger, order.id), /no such workflow/);
    await assert.rejects(engine.run(stranger, live.id), /no such run/);
    assert.deepEqual(await engine.list(stranger), []);

    // The look a list shows, and a new draft from given steps.
    const copy = await engine.create(alice, {
      name: 'Copy',
      icon: 'Hierarchy',
      color: 'green',
      graph: { blocks: [block('start', builtIn.manual)], links: [] },
    });
    assert.deepEqual(
      [copy.icon, copy.color, copy.graph.blocks.length, copy.createdById],
      ['Hierarchy', 'green', 1, 'alice'],
    );
    const empty = await engine.create(alice, { name: 'Empty' });
    assert.equal(empty.graph.blocks.length, 0);

    // A page of runs with their steps, filtered by their fields.
    const page = await engine.searchRuns(alice, {
      workflowId: order.id,
      filter: { mode: { equals: 'live' } },
      pageSize: 5,
    });
    assert.equal(page.total, 1);
    assert.equal(page.items[0].id, live.id);
    assert.ok(page.items[0].steps.length > 0);
    assert.equal(
      (
        await engine.searchRuns(alice, {
          workflowId: order.id,
          filter: { status: { in: ['cancelled'] } },
        })
      ).total,
      0,
    );
    await assert.rejects(
      engine.searchRuns(alice, { workflowId: order.id, filter: { input: { equals: 1 } } }),
      (error) => error.reason === 'WORKFLOW_RUN_SEARCH',
    );

    // An app event given to the triggers and awaited; the record it names is read only when a
    // workflow starts from it.
    const loads = [];
    engine.addTrigger(
      'test.happened',
      defineWorkflowTrigger({
        label: 'Something happened',
        event: 'test.happened',
        start: (event) => ({ owner: event.owner, key: event.id, data: { id: event.id } }),
        matches: (settings, event) => !settings.only || settings.only === event.id,
        load: (event, { owner }) => {
          loads.push(owner);
          return { ...event, record: { id: event.id, title: 'Loaded' } };
        },
      }),
    );
    assert.equal(await engine.dispatch('test.happened', { owner: 'studio', id: 'e1' }), 0);
    assert.equal(loads.length, 0, 'nothing listens yet: nothing is read');
    const listener = await engine.create(alice, {
      name: 'Listener',
      graph: { blocks: [block('start', 'test.happened', { only: 'e2' })], links: [] },
    });
    await engine.publish(alice, { id: listener.id, expectedVersion: listener.version });
    assert.equal(await engine.dispatch('test.happened', { owner: 'studio', id: 'e1' }), 0);
    assert.equal(await engine.dispatch('test.happened', { owner: 'studio', id: 'e2' }), 1);
    assert.equal(await engine.dispatch('test.happened', { owner: 'studio', id: 'e2' }), 0, 'once');
    // A paused owner (the app switched its workflows off) starts nothing from events.
    pausedOwners.add('studio');
    assert.equal(
      await engine.dispatch('test.happened', { owner: 'studio', id: 'e2b' }),
      0,
      'paused',
    );
    pausedOwners.delete('studio');

    // A paused owner's schedule skips its slot (no run) and keeps the next one.
    const nightly = await engine.create(alice, {
      name: 'Nightly',
      graph: {
        blocks: [block('night', 'workflows.schedule', { cron: '0 2 * * *', timezone: 'UTC' })],
        links: [],
      },
    });
    const nightlyLive = await engine.publish(alice, {
      id: nightly.id,
      expectedVersion: nightly.version,
    });
    const slot = {
      workflowId: nightly.id,
      revision: nightlyLive.publishedRevision,
      block: 'night',
    };
    pausedOwners.add('studio');
    await engine.scheduled('studio', { ...slot, slot: '2026-12-11T02:00:00.000Z' });
    assert.equal(
      (await engine.runs(alice, { workflowId: nightly.id })).length,
      0,
      'paused: no run',
    );
    pausedOwners.delete('studio');
    await engine.scheduled('studio', { ...slot, slot: '2026-12-12T02:00:00.000Z' });
    assert.equal(
      (await engine.runs(alice, { workflowId: nightly.id })).length,
      1,
      'on again: the slot runs',
    );
    assert.deepEqual(loads, ['studio', 'studio']);
    await settle();
    const [heard] = await engine.runs(alice, { workflowId: listener.id });
    assert.equal((await engine.run(alice, heard.id)).input.record.title, 'Loaded');

    // The app's own values: references read them, and a step gets every source.
    const seen = [];
    engine.addStep(
      'test.look',
      defineWorkflowStep({
        label: 'Look',
        run: ({ settings, sources }) => {
          seen.push([settings.owner, sources.variables.owner, sources.steps.start !== undefined]);
        },
      }),
    );
    const looker = await engine.create(alice, {
      name: 'Looker',
      graph: {
        blocks: [
          block('start', builtIn.manual),
          block('look', 'test.look', { inputBindings: bound({ owner: '{{variables.owner}}' }) }),
        ],
        links: [link('start', 'look')],
      },
    });
    await engine.try(alice, { id: looker.id });
    await settle();
    assert.deepEqual(seen, [['studio', 'studio', true]]);

    // Ways that come from a block's own values: a link may leave by one of them.
    engine.addStep(
      'test.pick',
      defineWorkflowStep({
        label: 'Pick',
        ways: (values) => Object.fromEntries((values.cases ?? []).map((name) => [name, name])),
        run: ({ data }) => ({ way: data.pick }),
      }),
    );
    const picker = await engine.create(alice, {
      name: 'Picker',
      graph: {
        blocks: [
          block('start', builtIn.manual),
          block('pick', 'test.pick', { cases: ['a', 'b'] }),
          block('look', 'test.look', { owner: 'b' }),
        ],
        links: [link('start', 'pick'), link('pick', 'look', 'b')],
      },
    });
    const picked = await engine.try(alice, { id: picker.id, data: { pick: 'b' } });
    const wrong = await engine.try(alice, { id: picker.id, data: { pick: 'c' } });
    await settle();
    assert.equal((await engine.run(alice, picked.id)).status, 'succeeded');
    assert.deepEqual(seen.at(-1), ['b', 'studio', true]);
    assert.match((await engine.run(alice, wrong.id)).error, /does not have/);

    // The app may choose the id (a template's install finds what it made).
    const chosen = '0f9c6a52-6a3e-4c8e-9a51-3c1d2f4b5a60';
    assert.equal((await engine.create(alice, { name: 'Chosen', id: chosen })).id, chosen);
    await assert.rejects(engine.create(alice, { name: 'Again', id: chosen }));
    await assert.rejects(engine.create(alice, { name: 'Bad', id: 'nope' }), /UUID/);

    // Old finished runs go with their steps; newer ones stay.
    const before = await data.trusted.workflowRun.count({});
    assert.equal(await engine.sweep({ finishedDays: 30, failedDays: 90 }), 0);
    const later = new Date(Date.now() + 40 * 86_400_000);
    const swept = await engine.sweep({ finishedDays: 30, failedDays: 90, now: later });
    const failed = await data.trusted.workflowRun.count({ where: { status: 'failed' } });
    assert.equal(
      swept,
      before - failed - (await data.trusted.workflowRun.count({ where: { finishedAt: null } })),
    );
    assert.equal(
      await data.trusted.workflowStep.count({ where: { run: { status: 'succeeded' } } }),
      0,
    );
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
