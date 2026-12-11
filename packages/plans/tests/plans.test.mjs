import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import {
  definePlanFeature,
  discoverPlanFeatures,
  planSetSchema,
  PlanService,
} from '../dist/index.js';
import plans from '../dist/server/services/plans.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });
const set = {
  default: 'free',
  plans: [
    { id: 'free', name: 'Free', summary: 'To try it.', badge: true, features: { notes: 3 } },
    { id: 'team', name: 'Team', features: { notes: 0, 'voice-calls': true, gone: 5 } },
  ],
  organizations: { agency: 'team' },
};

test('the built package ships its table and its file kind; a feature is named by its file', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/plans.zmodel'), 'utf8');
  assert.match(model, /model StoredPlanSet \{[^}]*@@server/);
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime, kind.from]),
    [['plan-features', 'server', '@bitakit/plans']],
  );
  const found = discoverPlanFeatures(
    [
      {
        path: 'voice-calls',
        value: definePlanFeature({ kind: 'boolean', label: 'Voice calls', default: false }),
      },
    ],
    'calls',
  );
  assert.deepEqual(
    found.map((feature) => [feature.id, feature.plugin]),
    [['voice-calls', 'calls']],
  );
  assert.equal(planSetSchema.safeParse({ default: 'pro', plans: set.plans }).success, false);
  // Without a source there are no plans: a feature answers its default.
  const bare = new PlanService({
    features: () => [{ id: 'notes', kind: 'number', label: 'Notes', default: 7 }],
    organization: () => ({ organizationId: 'studio' }),
  });
  assert.equal(await bare.value('studio', 'notes'), 7);
  assert.equal(await bare.of('studio'), null);
});

test('plans answer per organization; a stored set wins over the configured one and is saved by version', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-plans-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'plans-test',
        type: 'module',
        bitakit: { id: 'plans', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/plans.zmodel'),
      join(root, 'src/server/models/plans.zmodel'),
    );
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
          },
        }),
        definePlugin({ id: 'plans', services: { plans } }),
      ],
      configOverrides: { plans: { set } },
    });
    dispose = runtime.mount();
    const service = runtime.services.plans.plans;
    const data = runtime.services.host.database;
    service.register(
      { id: 'notes', kind: 'number', ceiling: true, label: 'Notes', default: 0 },
      'notes',
    );
    const release = service.register(
      { id: 'voice-calls', kind: 'boolean', label: 'Voice calls', default: false },
      'calls',
    );
    assert.throws(
      () => service.register({ id: 'notes', kind: 'number', label: 'Again', default: 1 }, 'other'),
      /declared twice \(notes and other\)/,
    );
    assert.throws(
      () => service.register({ id: 'Bad.Id', kind: 'number', label: 'x', default: 1 }),
      /not a feature id/,
    );

    // The configured set: the default plan for everyone, another one for the named organization.
    assert.equal(await service.value('studio', 'notes'), 3);
    assert.equal(await service.allows('studio', 'voice-calls'), false);
    assert.equal(await service.value('agency', 'notes'), 0);
    assert.equal(await service.allows('agency', 'voice-calls'), true);
    assert.deepEqual((await service.of('agency')).plan.id, 'team');
    await assert.rejects(service.value('studio', 'never-declared'), /not declared/);
    // As people of the organization see it: only declared features, a ceiling of 0 is "no limit".
    assert.deepEqual(await service.view(request('ada', 'agency')), {
      plan: {
        id: 'team',
        name: 'Team',
        summary: '',
        badge: false,
        contact: '',
        features: [
          { id: 'notes', kind: 'number', label: 'Notes', value: 0, unlimited: true },
          { id: 'voice-calls', kind: 'boolean', label: 'Voice calls', value: true },
        ],
      },
    });
    await assert.rejects(service.view(request('ada')), /organization/i);

    // An admin stores a set: checked, saved against the version read, in force at once.
    let state = await service.state();
    assert.deepEqual(
      [state.stored, state.version, state.features.map((feature) => feature.id)],
      [false, 0, ['notes', 'voice-calls']],
    );
    const next = {
      default: 'free',
      plans: [{ id: 'free', name: 'Free', features: { notes: 10 } }],
      organizations: {},
    };
    await assert.rejects(
      service.save({ set: { ...next, default: 'pro' }, version: 0 }),
      (error) => error.reason === 'PLANS_INVALID' && error.status === 400,
    );
    await assert.rejects(
      service.save({
        set: { ...next, plans: [{ id: 'free', name: 'Free', features: { exports: true } }] },
        version: 0,
      }),
      /No installed plugin declares the feature "exports"/,
    );
    await assert.rejects(
      service.save({ set: next, version: 3 }),
      (error) => error.reason === 'PLANS_CHANGED' && error.status === 409,
    );
    assert.deepEqual((await service.save({ set: next, version: 0, by: 'operator' })).version, 1);
    assert.equal(await service.value('studio', 'notes'), 10);
    assert.equal(
      await service.value('agency', 'notes'),
      10,
      'the stored set replaces the configured one as a whole',
    );
    await assert.rejects(
      service.save({ set: next, version: 0 }),
      (error) => error.reason === 'PLANS_CHANGED',
    );
    assert.equal(
      (await service.save({ set: { ...next, organizations: { agency: 'free' } }, version: 1 }))
        .version,
      2,
    );
    state = await service.state();
    assert.deepEqual([state.stored, state.version], [true, 2]);

    // No request reads the stored set through its own database: the table is the server's.
    assert.deepEqual(await data.as(request('ada', 'agency')).storedPlanSet.findMany(), []);
    assert.equal((await data.trusted.storedPlanSet.findMany()).length, 1);
    // A feature that left with its plugin is not answered any more.
    release();
    await assert.rejects(service.allows('agency', 'voice-calls'), /not declared/);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});

test('a plan names its prices; an organization’s paid plan comes after the one an admin set', async () => {
  const priced = {
    default: 'free',
    plans: [
      { id: 'free', name: 'Free', features: { notes: 3 } },
      {
        id: 'team',
        name: 'Team',
        features: { notes: 0 },
        prices: { month: 'price_m', year: 'price_y' },
      },
    ],
    organizations: { agency: 'free' },
  };
  assert.equal(planSetSchema.safeParse(priced).success, true);
  // A price leads to one plan only.
  const twice = planSetSchema.safeParse({
    ...priced,
    plans: [...priced.plans, { id: 'more', name: 'More', prices: { month: 'price_m' } }],
  });
  assert.match(twice.error.issues[0].message, /belongs to the plans “team” and “more”/);

  const book = new PlanService({
    features: () => [{ id: 'notes', kind: 'number', label: 'Notes', default: 1 }],
    organization: () => ({ organizationId: 'studio' }),
  });
  const set = planSetSchema.parse(priced);
  book.addSource({ id: 'configured', read: () => set });
  const paid = { studio: 'team', agency: 'team', ghost: 'gone' };
  const remove = book.addAssignment({ id: 'billing', planOf: (id) => paid[id] ?? null });
  assert.throws(() => book.addAssignment({ id: 'billing', planOf: () => null }), /billing/);
  assert.deepEqual(
    [(await book.of('studio')).plan.id, (await book.of('studio')).isDefault],
    ['team', false],
  );
  assert.equal((await book.of('agency')).plan.id, 'free', 'the admin’s choice wins');
  assert.equal(
    (await book.of('ghost')).plan.id,
    'free',
    'a plan the set does not define is ignored',
  );
  assert.equal((await book.of('nobody')).plan.id, 'free');
  assert.deepEqual(book.viewOf(set.plans[1]).features, [
    { id: 'notes', kind: 'number', label: 'Notes', value: 0 },
  ]);
  remove();
  assert.equal((await book.of('studio')).plan.id, 'free');
});
