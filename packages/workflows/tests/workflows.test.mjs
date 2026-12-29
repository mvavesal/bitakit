import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { defineIntegration } from '@bitakit/integrations';
import integrationsServer from '@bitakit/integrations/server';
import jobsPlugin from '@bitakit/jobs/server';
import { defineSecrets } from '@bitakit/secrets/server';
import { z } from 'zod';
import {
  bindingFromText,
  blockValues,
  builtIn,
  defineWorkflowStep,
  formValues,
  insertStep,
  removeStep,
  resolveBinding,
  settingsOf,
  textFromBinding,
  wayOf,
  workflowGraph,
} from '../dist/index.js';
import workflowsServer from '../dist/server.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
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

// A service like Stripe, as in the integrations test: signed events, one action.
const asked = [];
const acme = defineIntegration({
  label: 'Acme Pay',
  description: 'Payments.',
  settings: z.object({
    account: z.string().min(3),
    apiKey: z.string().startsWith('sk_').meta({ secret: true }),
    signingSecret: z.string().startsWith('whsec_').meta({ secret: true }),
  }),
  inbound: {
    events: { 'invoice.paid': 'Invoice paid' },
    verify({ headers, body }, { secrets, crypto }) {
      const [seconds, signature] = (headers.get('acme-signature') ?? '').split(',');
      const expected = crypto.hmacSha256Hex(secrets.signingSecret ?? '', `${seconds}.${body}`);
      if (!signature || !crypto.safeEqual(signature, expected)) return { ok: false };
      const event = JSON.parse(body);
      return { ok: true, id: event.id, type: event.type, data: event.data };
    },
  },
  actions: {
    'payment-link': {
      label: 'Create a payment link',
      input: z.object({ amount: z.number().int().positive() }),
      run: ({ secrets, settings, input }) => {
        asked.push(input.amount);
        return {
          url: `https://pay.example/${settings.account}/${input.amount}`,
          key: secrets.apiKey.slice(0, 3),
        };
      },
    },
  },
});
const signed = (secret, body) => {
  const seconds = Math.floor(Date.now() / 1000);
  return {
    'content-type': 'application/json',
    'acme-signature': `${seconds},${createHmac('sha256', secret).update(`${seconds}.${body}`).digest('hex')}`,
  };
};

test('the built package ships its tables, its permission, its file kinds, its jobs and the condition', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/workflows.zmodel'), 'utf8');
  for (const name of ['Workflow', 'WorkflowRun', 'WorkflowStep', 'WorkflowVersion'])
    assert.match(model, new RegExp(`model ${name} \\{[^}]*@@owner\\(ownerId\\)`));
  assert.match(model, /model WorkflowRun \{[^}]*@@unique\(\[ownerId, workflowId, key\]\)/);
  const permissions = await readFile(resolve(here, '../dist/plugin.permissions.json'), 'utf8');
  assert.match(permissions.replace(/\s/g, ''), /"workflows":\["manage"\]/);
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime]),
    [
      ['workflow-steps', 'server'],
      ['workflow-triggers', 'server'],
    ],
  );
  const server = workflowsServer();
  assert.deepEqual(
    server.contributions.jobs.map((job) => job.id),
    ['workflows.run', 'workflows.schedule'],
  );
  assert.deepEqual(
    server.contributions['workflow-steps'].map((step) => step.id),
    ['workflows.condition'],
  );
});

test('a written text with references becomes a binding the engine fills in', () => {
  const binding = bindingFromText('Paid {{ data.amount }} by {{data.customer}}');
  assert.deepEqual(binding.parts, [
    { kind: 'text', text: 'Paid ' },
    { kind: 'reference', path: ['data', 'amount'] },
    { kind: 'text', text: ' by ' },
    { kind: 'reference', path: ['data', 'customer'] },
  ]);
  assert.equal(textFromBinding(binding), 'Paid {{data.amount}} by {{data.customer}}');
  assert.equal(bindingFromText('no reference'), null);
  const sources = { data: { amount: 1200, customer: 'cus_1' } };
  assert.equal(resolveBinding(binding, sources), 'Paid 1200 by cus_1');
  assert.equal(
    resolveBinding(bindingFromText('{{data.amount}}'), sources),
    1200,
    'one reference keeps its kind',
  );
  assert.throws(
    () => resolveBinding(bindingFromText('{{data.missing}}'), sources),
    /no value at data\.missing/,
  );
  assert.deepEqual(
    settingsOf(
      { amount: 0, note: 'x', inputBindings: bound({ amount: '{{data.amount}}' }) },
      sources,
    ),
    { amount: 1200, note: 'x' },
  );
  // The stored shape is KnightCMS's: unique blocks, links between them, no circles.
  const step = (id) => block(id, 'workflows.condition');
  assert.equal(
    workflowGraph.safeParse({ blocks: [step('a'), step('a')], links: [] }).success,
    false,
  );
  assert.equal(
    workflowGraph.safeParse({ blocks: [step('a')], links: [link('a', 'missing')] }).success,
    false,
  );
  assert.equal(
    workflowGraph.safeParse({
      blocks: [step('a'), step('b')],
      links: [link('a', 'b'), link('b', 'a')],
    }).success,
    false,
  );
  assert.deepEqual(workflowGraph.parse({ blocks: [step('a')], links: [] }).groups, []);
});

test('the screens change a path: steps go in and out, written references become bindings', () => {
  const routes = (graph) =>
    graph.links.map((item) => [item.source, wayOf(item), item.target]).sort();
  const empty = { blocks: [block('start', builtIn.manual)], links: [], groups: [] };
  let next = insertStep(
    empty,
    { block: 'start', way: 'next' },
    {
      definition: 'workflows.condition',
      ways: ['yes', 'no'],
    },
  );
  assert.equal(next.id, 'condition');
  next = insertStep(
    next.graph,
    { block: 'condition', way: 'yes' },
    { definition: 'test.echo', ways: ['next'] },
  );
  assert.equal(next.id, 'echo');
  // A step put between: what followed continues on its first way.
  const between = insertStep(
    next.graph,
    { block: 'start', way: 'next' },
    {
      definition: 'test.echo',
      ways: ['next'],
    },
  );
  assert.equal(between.id, 'echo-2', 'a readable id, unique');
  assert.deepEqual(routes(between.graph), [
    ['condition', 'yes', 'echo'],
    ['echo-2', 'next', 'condition'],
    ['start', 'next', 'echo-2'],
  ]);
  assert.equal(workflowGraph.safeParse(between.graph).success, true);
  assert.throws(
    () =>
      insertStep(
        between.graph,
        { block: 'start', way: 'next' },
        { definition: 'test.end', ways: [] },
      ),
    /ends a path/,
  );
  // Out with one way on: what followed moves up. Out with lanes: they go with it.
  const without = removeStep(between.graph, 'echo-2');
  assert.deepEqual(without.removed, ['echo-2']);
  assert.deepEqual(routes(without.graph), [
    ['condition', 'yes', 'echo'],
    ['start', 'next', 'condition'],
  ]);
  const bare = removeStep(without.graph, 'condition', { lanes: true });
  assert.deepEqual(bare.removed.sort(), ['condition', 'echo']);
  assert.deepEqual(
    bare.graph.blocks.map((item) => item.id),
    ['start'],
  );
  assert.deepEqual(bare.graph.links, []);

  // A form's values: references become bindings, a number field's text a number, an empty text
  // no value; what the form does not show stays.
  const fields = [
    { key: 'amount', kind: 'number' },
    { key: 'count', kind: 'number' },
    { key: 'note', kind: 'text' },
    { key: 'empty', kind: 'text' },
  ];
  const values = blockValues(
    fields,
    { amount: '{{data.amount}}', count: '7', note: '12', empty: '' },
    { kept: 1, amount: 5, empty: 'old', inputBindings: { other: bindingFromText('{{x}}') } },
  );
  assert.deepEqual(Object.keys(values).sort(), ['count', 'inputBindings', 'kept', 'note']);
  assert.equal(values.count, 7);
  assert.equal(values.note, '12');
  assert.deepEqual(Object.keys(values.inputBindings).sort(), ['amount', 'other']);
  assert.deepEqual(formValues(values), {
    kept: 1,
    count: 7,
    note: '12',
    other: '{{x}}',
    amount: '{{data.amount}}',
  });
});

test('workflows start by hand, by a service’s event and on a schedule; steps follow their ways', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-workflows-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'workflows-test',
        type: 'module',
        bitakit: { id: 'workflows', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    for (const [from, name] of [
      ['../src/server/models/workflows.zmodel', 'workflows.zmodel'],
      ['../../jobs/src/server/models/job.zmodel', 'job.zmodel'],
      ['../../integrations/src/server/models/integrations.zmodel', 'integrations.zmodel'],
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
    const integrations = integrationsServer();
    const server = workflowsServer();
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
            secrets: defineSecrets({ key: 'k'.repeat(48) }),
          },
        }),
        jobsPlugin(),
        // The services alone: a test runtime takes no server operations.
        definePlugin({
          id: 'integrations',
          events: integrations.events,
          services: integrations.services,
          contributions: { jobs: integrations.contributions.jobs },
        }),
        definePlugin({
          id: 'workflows',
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
    const hub = runtime.services.integrations.connections;
    const queue = runtime.services.jobs.queue;
    const data = runtime.services.host.database;
    const settle = async () => {
      for (let round = 0; round < 200; round++) {
        await queue.drain();
        const busy = await data.trusted.job.count({
          where: { leaseOwner: { not: null }, status: 'pending' },
        });
        const due = await data.trusted.job.count({
          where: { status: 'pending', nextAttemptAt: { lte: new Date() } },
        });
        if (!busy && !due) return;
        await new Promise((done) => setTimeout(done, 15));
      }
      throw new Error('The jobs did not settle.');
    };

    // Steps of this test, as a plugin's step files would offer them.
    const calls = [];
    const echo = defineWorkflowStep({
      label: 'Echo',
      settings: z.object({ text: z.string().min(1).meta({ title: 'Text' }) }),
      run: ({ settings, key }) => {
        calls.push({ text: settings.text, key });
        return { output: { text: settings.text, token: 'never-kept' } };
      },
    });
    const releaseEcho = engine.addStep('test.echo', echo, 'test');
    let broken = true;
    engine.addStep(
      'test.flaky',
      defineWorkflowStep({
        label: 'Flaky',
        run: () => {
          if (broken) throw new Error('The service did not answer.');
          return { output: { ok: true } };
        },
      }),
      'test',
    );
    let open;
    const gate = new Promise((done) => (open = done));
    let entered;
    const inside = new Promise((done) => (entered = done));
    engine.addStep(
      'test.gate',
      defineWorkflowStep({
        label: 'Gate',
        run: async () => {
          entered();
          await gate;
          return { output: {} };
        },
      }),
      'test',
    );
    assert.throws(() => engine.addStep('test.echo', echo, 'other'), /comes twice/);
    assert.throws(() => engine.addStep('workflows.manual', echo, 'other'), /comes twice/);
    assert.throws(() => engine.addStep('Echo', echo, 'other'), /no usable name/);
    hub.add('acme', acme, 'payments');

    // What the app offers: the built-in starts, a service's event; the file steps and its actions.
    const catalog = engine.catalog();
    assert.deepEqual(
      catalog.triggers.map((entry) => entry.id),
      [builtIn.manual, builtIn.schedule, 'integrations.acme'],
    );
    assert.deepEqual(
      catalog.steps.map((entry) => entry.id),
      [
        builtIn.call,
        builtIn.forEach,
        'workflows.condition',
        'test.echo',
        'test.flaky',
        'test.gate',
        'integrations.acme.payment-link',
      ],
    );
    const condition = catalog.steps.find((entry) => entry.id === 'workflows.condition');
    assert.deepEqual(
      condition.ways.map((way) => way.id),
      ['yes', 'no'],
    );
    assert.deepEqual(
      condition.fields.map((field) => [field.key, field.kind]),
      [
        ['value', 'text'],
        ['operator', 'choice'],
        ['compare', 'text'],
      ],
    );
    // A field with a default always has a value: the form never offers it as optional.
    const operator = condition.fields[1];
    assert.equal(operator.optional, false);
    assert.equal(operator.default, 'equals');
    assert.deepEqual(
      catalog.steps.at(-1).fields.map((field) => [field.key, field.kind]),
      [['amount', 'number']],
    );

    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');
    await assert.rejects(
      engine.create(request('dave'), { name: 'x', trigger: builtIn.manual }),
      /belong to an organization/,
    );
    await assert.rejects(
      engine.create(alice, { name: 'x', trigger: 'nope.nope' }),
      /no such start/,
    );

    // Started by hand: a draft, its checks, publishing, a run along the condition's yes.
    const greet = await engine.create(alice, { name: 'Greet', trigger: builtIn.manual });
    assert.equal(greet.enabled, false);
    assert.equal(greet.revision, 1);
    assert.equal(greet.publishedRevision, 0);
    assert.deepEqual(
      greet.graph.blocks.map((item) => item.definition),
      [builtIn.manual],
    );
    const start = greet.graph.blocks[0];
    let current = await engine.save(alice, {
      id: greet.id,
      expectedVersion: greet.version,
      graph: {
        blocks: [start, block('lost', 'test.echo'), block('ghost', 'nope.step')],
        links: [],
      },
    });
    assert.equal(current.revision, 2);
    await assert.rejects(
      engine.publish(alice, { id: greet.id, expectedVersion: current.version }),
      (error) =>
        error.reason === 'WORKFLOW_NOT_READY' &&
        error.issues.some((issue) => issue.path[0] === 'ghost') &&
        error.issues.some((issue) => issue.path[0] === 'lost' && /not reached/.test(issue.message)),
    );
    await assert.rejects(
      engine.save(alice, { id: greet.id, expectedVersion: 1, name: 'Late' }),
      (error) => error.code === 'CONFLICT' && error.reason === 'WORKFLOW_CHANGED',
    );
    current = await engine.save(alice, {
      id: greet.id,
      expectedVersion: current.version,
      graph: {
        blocks: [
          start,
          block('check', 'workflows.condition', {
            operator: 'equals',
            compare: 'alice',
            inputBindings: bound({ value: '{{startedBy.name}}' }),
          }),
          block('hello', 'test.echo', {
            inputBindings: bound({ text: 'Hello {{startedBy.name}}' }),
          }),
          block('other', 'test.echo', { text: 'Not alice' }),
        ],
        links: [
          link('start', 'check'),
          link('check', 'hello', 'yes'),
          link('check', 'other', 'no'),
        ],
      },
    });
    await assert.rejects(
      engine.start(alice, { id: greet.id }),
      (error) => error.reason === 'WORKFLOW_NOT_MANUAL',
      'nothing runs before it is published',
    );
    const published = await engine.publish(alice, {
      id: greet.id,
      expectedVersion: current.version,
    });
    assert.equal(published.enabled, true);
    assert.equal(published.publishedRevision, published.revision);
    assert.equal(published.manual, true);
    const first = await engine.start(alice, { id: greet.id });
    assert.equal(first.status, 'queued');
    await settle();
    const done = await engine.run(alice, first.id);
    assert.equal(done.status, 'succeeded', done.error ?? '');
    assert.deepEqual(
      done.steps.map((step) => [step.block, step.status, step.way]),
      [
        ['start', 'succeeded', 'next'],
        ['check', 'succeeded', 'yes'],
        ['hello', 'succeeded', 'next'],
      ],
    );
    assert.deepEqual(calls, [{ text: 'Hello alice', key: `${first.id}:hello` }]);
    assert.deepEqual(done.steps[2].input, { text: 'Hello alice' });
    assert.deepEqual(
      done.steps[2].output,
      { text: 'Hello alice', token: '[hidden]' },
      'a field named like a secret is never kept',
    );
    assert.equal((await engine.list(alice))[0].lastRun.status, 'succeeded');
    // A run that goes on (the server stopped) does not repeat a step that succeeded.
    await data.trusted.workflowRun.updateMany({
      where: { id: first.id },
      data: { status: 'running', finishedAt: null },
    });
    await engine.execute('studio', first.id, new AbortController().signal);
    assert.equal(calls.length, 1);
    assert.equal((await engine.run(alice, first.id)).status, 'succeeded');

    // A step that fails ends its run as failed, with the step's name in the reason.
    const fragile = await engine.create(alice, { name: 'Fragile', trigger: builtIn.manual });
    let fragileView = await engine.save(alice, {
      id: fragile.id,
      expectedVersion: fragile.version,
      graph: {
        blocks: [fragile.graph.blocks[0], block('call', 'test.flaky')],
        links: [link('start', 'call')],
      },
    });
    fragileView = await engine.publish(alice, {
      id: fragile.id,
      expectedVersion: fragileView.version,
    });
    const failing = await engine.start(alice, { id: fragile.id });
    await settle();
    const failed = await engine.run(alice, failing.id);
    assert.equal(failed.status, 'failed');
    assert.match(failed.error, /Flaky: The service did not answer/);
    broken = false;

    // Cancelling: the step that runs ends, nothing after it starts.
    const slow = await engine.create(alice, { name: 'Slow', trigger: builtIn.manual });
    let slowView = await engine.save(alice, {
      id: slow.id,
      expectedVersion: slow.version,
      graph: {
        blocks: [
          slow.graph.blocks[0],
          block('wait', 'test.gate'),
          block('after', 'test.echo', { text: 'after' }),
        ],
        links: [link('start', 'wait'), link('wait', 'after')],
      },
    });
    slowView = await engine.publish(alice, { id: slow.id, expectedVersion: slowView.version });
    const waiting = await engine.start(alice, { id: slow.id });
    void queue.drain();
    await inside;
    assert.equal((await engine.cancel(alice, waiting.id)).status, 'cancelled');
    open();
    await settle();
    const stopped = await engine.run(alice, waiting.id);
    assert.equal(stopped.status, 'cancelled');
    assert.deepEqual(
      stopped.steps.map((step) => step.block),
      ['start', 'wait'],
    );
    assert.equal(
      calls.some((call) => call.text === 'after'),
      false,
    );

    // A service's event: the condition picks the way, the service's action runs with the
    // organization's connection; each event starts each workflow once.
    const heard = [];
    runtime.events.on('integrations.received', (event) => heard.push(event.data));
    await hub.connect(alice, {
      integration: 'acme',
      settings: { account: 'acct_1', apiKey: 'sk_live_1', signingSecret: 'whsec_s' },
    });
    const paid = await engine.create(alice, { name: 'Paid', trigger: 'integrations.acme' });
    let paidView = await engine.save(alice, {
      id: paid.id,
      expectedVersion: paid.version,
      graph: {
        blocks: [
          { ...paid.graph.blocks[0], values: { type: 'invoice.paid' } },
          block('big', 'workflows.condition', {
            operator: 'greater',
            compare: '1000',
            inputBindings: bound({ value: '{{data.amount}}' }),
          }),
          block('pay', 'integrations.acme.payment-link', {
            inputBindings: bound({ amount: '{{data.amount}}' }),
          }),
        ],
        links: [link('start', 'big'), link('big', 'pay', 'yes')],
      },
    });
    paidView = await engine.publish(alice, { id: paid.id, expectedVersion: paidView.version });
    assert.equal(paidView.manual, false);
    await assert.rejects(
      engine.start(alice, { id: paid.id }),
      (error) => error.reason === 'WORKFLOW_NOT_MANUAL',
    );
    const hook = (await hub.overview(alice)).items[0].connection.address.split('/').pop();
    const send = (id, amount) => {
      const body = JSON.stringify({ id, type: 'invoice.paid', data: { amount } });
      return hub.receive({ hook, body, headers: signed('whsec_s', body) });
    };
    await send('evt_1', 1200);
    await send('evt_2', 300);
    await settle();
    await settle();
    const paidRuns = await engine.runs(alice, { workflowId: paid.id });
    assert.equal(paidRuns.length, 2);
    const byEvent = Object.fromEntries(
      await Promise.all(
        paidRuns.map(async (run) => {
          const found = await engine.run(alice, run.id);
          return [found.input.id, found];
        }),
      ),
    );
    assert.equal(byEvent.evt_1.status, 'succeeded', byEvent.evt_1.error ?? '');
    assert.deepEqual(
      byEvent.evt_1.steps.map((step) => [step.block, step.way]),
      [
        ['start', 'next'],
        ['big', 'yes'],
        ['pay', 'next'],
      ],
    );
    assert.deepEqual(byEvent.evt_1.steps[2].output, {
      url: 'https://pay.example/acct_1/1200',
      key: 'sk_',
    });
    assert.equal(byEvent.evt_2.status, 'succeeded', 'a way that leads nowhere ends the run');
    assert.deepEqual(
      byEvent.evt_2.steps.map((step) => [step.block, step.way]),
      [
        ['start', 'next'],
        ['big', 'no'],
      ],
    );
    // The server stopped in the middle of the action: the service is not asked a second time.
    const { id: cutOff } = byEvent.evt_1;
    const stillOpen = { status: 'running', finishedAt: null };
    await data.trusted.workflowRun.updateMany({ where: { id: cutOff }, data: stillOpen });
    await data.trusted.workflowStep.updateMany({
      where: { runId: cutOff, block: 'pay' },
      data: stillOpen,
    });
    await engine.execute('studio', cutOff, new AbortController().signal, false);
    const ended = await engine.run(alice, cutOff);
    assert.equal(ended.status, 'failed');
    assert.match(ended.error, /^Acme Pay: Create a payment link: .* it may be done already/);
    assert.deepEqual(asked, [1200]);
    // The same event once more (published again): no second run.
    runtime.events.emit('integrations.received', heard[0]);
    await new Promise((done) => setTimeout(done, 50));
    await settle();
    assert.equal((await engine.runs(alice, { workflowId: paid.id })).length, 2);
    // Another organization sees none of it.
    assert.deepEqual(await engine.list(carol), []);
    await assert.rejects(engine.get(carol, paid.id), (error) => error.code === 'NOT_FOUND');
    // Switched off, its events start nothing.
    await engine.setEnabled(alice, {
      id: paid.id,
      enabled: false,
      expectedVersion: paidView.version,
    });
    await send('evt_3', 5000);
    await settle();
    await settle();
    assert.equal((await engine.runs(alice, { workflowId: paid.id })).length, 2);

    // On a schedule: publishing sets up the next slot; each slot starts one run and the next slot.
    const nightly = await engine.create(alice, { name: 'Nightly', trigger: builtIn.schedule });
    assert.deepEqual(nightly.graph.blocks[0].values, { timezone: 'UTC' });
    await assert.rejects(
      engine.publish(alice, { id: nightly.id, expectedVersion: nightly.version }),
      (error) => error.reason === 'WORKFLOW_NOT_READY',
      'a schedule needs its times',
    );
    let nightlyView = await engine.save(alice, {
      id: nightly.id,
      expectedVersion: nightly.version,
      graph: {
        blocks: [
          { ...nightly.graph.blocks[0], values: { cron: '0 2 * * *', timezone: 'UTC' } },
          block('note', 'test.echo', { text: 'night' }),
        ],
        links: [link('start', 'note')],
      },
    });
    nightlyView = await engine.publish(alice, {
      id: nightly.id,
      expectedVersion: nightlyView.version,
    });
    const slotsOf = async () =>
      (await data.trusted.job.findMany({ where: { name: 'workflows.schedule' } })).map(
        (job) => (typeof job.input === 'string' ? JSON.parse(job.input) : job.input).slot,
      );
    const armed = await slotsOf();
    assert.equal(armed.length, 1);
    assert.match(armed[0], /T02:00:00\.000Z$/);
    nightlyView = await engine.setEnabled(alice, {
      id: nightly.id,
      enabled: true,
      expectedVersion: nightlyView.version,
    });
    assert.equal((await slotsOf()).length, 1, 'one job per slot');
    const slot = {
      workflowId: nightly.id,
      revision: nightlyView.publishedRevision,
      block: 'start',
      slot: armed[0],
    };
    await engine.scheduled('studio', slot);
    await engine.scheduled('studio', slot);
    await settle();
    const nightlyRuns = await engine.runs(alice, { workflowId: nightly.id });
    assert.equal(nightlyRuns.length, 1, 'one run per slot');
    assert.equal(nightlyRuns[0].status, 'succeeded');
    assert.equal((await slotsOf()).length, 2, 'the next slot is set up');
    await engine.scheduled('studio', { ...slot, revision: 1, slot: '2031-01-01T02:00:00.000Z' });
    assert.equal(
      (await engine.runs(alice, { workflowId: nightly.id })).length,
      1,
      'the job of an older version does nothing',
    );

    // Deleting a workflow deletes its runs and their steps.
    const latest = await engine.get(alice, greet.id);
    await engine.remove(alice, { id: greet.id, expectedVersion: latest.version });
    await assert.rejects(engine.get(alice, greet.id), (error) => error.code === 'NOT_FOUND');
    assert.equal(await data.trusted.workflowRun.count({ where: { workflowId: greet.id } }), 0);
    assert.equal(await data.trusted.workflowStep.count({ where: { runId: first.id } }), 0);

    // A step taken away is no longer offered.
    releaseEcho();
    assert.equal(
      engine.catalog().steps.some((entry) => entry.id === 'test.echo'),
      false,
    );
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
