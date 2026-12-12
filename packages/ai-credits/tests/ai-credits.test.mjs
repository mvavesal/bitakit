import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { defineDatabase } from '@bitakit/data/server';
import models from '../../ai/dist/server/services/models.js';
import plans from '../../plans/dist/server/services/plans.js';
import {
  daysLeft,
  daysUntil,
  levelOf,
  limitReached,
  monthOf,
  packPrice,
  priceOf,
  renewalDay,
  wholeCredits,
} from '../dist/index.js';
import serverPlugin from '../dist/server.js';
import credits from '../dist/server/services/credits.js';

const here = dirname(fileURLToPath(import.meta.url));
const person = (user, organization, can = true) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user, email: `${user}@example.com` },
    organization: { id: organization },
    member: null,
    can: async () => can,
  });
const reason = (code, status) => (error) => error.reason === code && error.status === status;
const people = `
model Member {
  id             String @id
  organizationId String
  userId         String
}
model User {
  id    String  @id
  name  String
  image String?
}
`;

test('a call is priced by its tokens; the level, the month and the figures are plain rules', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/ai-credits.zmodel'), 'utf8');
  for (const table of ['AiCredit', 'AiCreditLimit'])
    assert.match(model, new RegExp(`model ${table} \\{[^}]*@@owner\\(ownerId\\)`));
  const call = { model: 'm', inputTokens: 1000, outputTokens: 200, cachedTokens: 400 };
  // 600 fresh × 1 + 400 cached × 0.1 + 200 written × 5, per 1,000 tokens.
  assert.equal(priceOf(call), 1.64);
  assert.equal(priceOf({ ...call, cachedTokens: 5000 }, {}), 1.1);
  assert.equal(priceOf(call, { m: { in: 0, out: 1, cached: 0 } }), 0.2);
  assert.deepEqual(
    [
      levelOf({ balance: 0, reference: 10 }),
      levelOf({ balance: 2, reference: 10 }),
      levelOf({ balance: 3, reference: 10 }),
      levelOf({ balance: 3, reference: 0 }),
    ],
    ['empty', 'low', 'ok', 'ok'],
  );
  assert.deepEqual(monthOf('2026-12-11'), {
    month: '2026-12',
    from: '2026-12-01',
    to: '2026-12-31',
    renews: '2027-01-01',
  });
  assert.deepEqual(daysUntil('2026-03-01', 3), ['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.deepEqual([wholeCredits(2.9), wholeCredits(2.1, true), wholeCredits(-0.4)], [2, 3, 0]);
  assert.equal(daysLeft(70, [{ credits: 0 }, { credits: 14 }]), 10);
  assert.equal(daysLeft(70, []), null);
  assert.equal(packPrice({ amount: 1000, currency: 'eur' }, 'en'), '€10.00');
  assert.equal(renewalDay('2027-01-01'), 'January 1, 2027');
  assert.deepEqual(
    [limitReached({ used: 3, limit: 3 }), limitReached({ used: 9, limit: null })],
    [true, false],
  );
});

test('model calls use up the credits; limits, packs and alerts work around them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-ai-credits-'));
  const tokens = { prompt: 1000, completion: 200 };
  const asked = [];
  const model = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      asked.push([request.url, request.headers.authorization, JSON.parse(body).model]);
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          id: 'chatcmpl-1',
          object: 'chat.completion',
          created: 1,
          model: 'small-model',
          choices: [
            { index: 0, message: { role: 'assistant', content: 'Hello' }, finish_reason: 'stop' },
          ],
          usage: {
            prompt_tokens: tokens.prompt,
            completion_tokens: tokens.completion,
            total_tokens: tokens.prompt + tokens.completion,
          },
        }),
      );
    });
  });
  await new Promise((done) => model.listen(0, '127.0.0.1', done));
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_API_URL = `http://127.0.0.1:${model.address().port}/v1`;
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'credits-test',
        type: 'module',
        bitakit: { id: 'credits-test', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    for (const [from, name] of [
      ['../../plans/src/server/models/plans.zmodel', 'plans.zmodel'],
      ['../../ai/src/server/models/ai.zmodel', 'ai.zmodel'],
      ['../src/server/models/ai-credits.zmodel', 'ai-credits.zmodel'],
    ])
      await cp(resolve(here, from), join(root, 'src/server/models', name));
    await writeFile(join(root, 'src/server/models/people.zmodel'), people);
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');

    // Stand-ins for billing and the inbox: they record what AI credits asked of them.
    let selling = true;
    const items = [];
    const bought = [];
    let purchased;
    const topics = new Map();
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
          },
        }),
        definePlugin({ id: 'plans', services: { plans } }),
        definePlugin({ id: 'ai', services: { models } }),
        definePlugin({
          id: 'billing',
          services: {
            store: defineService(() => ({
              ready: () => selling,
              addItem(id, item, plugin) {
                items.push([id, item.name, item.amount, plugin]);
                return () => {};
              },
              onPurchase(listener) {
                purchased = listener;
                return () => {};
              },
              async buy(ctx, input) {
                bought.push([ctx.organization.id, input]);
                return { url: 'https://pay.example/credits' };
              },
              async confirm(ctx, input) {
                return { handled: input.session === 'cs_test_paid' };
              },
            })),
          },
        }),
        definePlugin({
          id: 'inbox',
          services: {
            notes: defineService(() => ({
              register(id, topic) {
                topics.set(id, topic);
                return () => topics.delete(id);
              },
            })),
          },
        }),
        definePlugin({
          id: 'ai-credits',
          events: serverPlugin().events,
          services: { credits },
        }),
      ],
      configOverrides: {
        plans: {
          set: {
            default: 'free',
            plans: [
              { id: 'free', name: 'Free', features: {} },
              { id: 'team', name: 'Team', features: { 'ai-credits': 1000 } },
              { id: 'solo', name: 'Solo', features: {} },
            ],
            organizations: { agency: 'team', loner: 'solo' },
          },
        },
        ai: { models: [{ id: 'small-model', label: 'Small' }], perMinute: 0 },
        'ai-credits': { starter: 10, prices: { 'small-model': { in: 1, out: 5, cached: 0.1 } } },
      },
    });
    dispose = runtime.mount();
    await runtime.ready;
    const ai = runtime.services.ai.models;
    const book = runtime.services['ai-credits'].credits;
    const tables = runtime.services.host.database.trusted;
    for (const [id, name] of [
      ['ada', 'Ada'],
      ['bob', 'Bob'],
    ]) {
      await tables.user.create({ data: { id, name } });
      await tables.member.create({ data: { id: `m-${id}`, organizationId: 'studio', userId: id } });
    }
    const levels = [];
    runtime.events.on(['ai-credits.low', 'ai-credits.empty'], (event) =>
      levels.push([event.type, event.data.balance]),
    );
    const ada = person('ada', 'studio');
    const bob = person('bob', 'studio', false);
    const ask = (who, input = {}) => ai.text(who, { feature: 'test', prompt: 'Hi', ...input });

    // The first call grants the starter credits once; each call costs 2 credits (1,000 sent, 200 written).
    await ask(ada);
    assert.deepEqual(asked[0], ['/v1/chat/completions', 'Bearer test-key', 'small-model']);
    assert.deepEqual(await book.state('studio'), {
      organizationId: 'studio',
      balance: 8,
      reference: 10,
    });
    await ask(ada);
    await ask(ada);
    assert.deepEqual(levels, []);
    await ask(ada);
    assert.deepEqual(levels, [['ai-credits.low', 2]]);
    await ask(ada);
    assert.deepEqual(levels, [
      ['ai-credits.low', 2],
      ['ai-credits.empty', 0],
    ]);
    // Used up: the one who may buy is told to add credits, everyone else whom to ask.
    await assert.rejects(
      ask(ada),
      (error) =>
        reason('AI_CREDITS_EMPTY', 403)(error) && /Add credits to continue/.test(error.message),
    );
    await assert.rejects(
      ask(bob),
      (error) =>
        reason('AI_CREDITS_EMPTY', 403)(error) &&
        /Ask an owner or administrator/.test(error.message),
    );
    assert.equal(asked.length, 5);

    // Owners and admins are told through the inbox's topics.
    assert.deepEqual([...topics.keys()].sort(), ['ai-credits.empty', 'ai-credits.low']);
    // Their group has its own title, not the plugin id.
    for (const topic of topics.values()) assert.equal(topic.sectionLabel, 'AI credits');
    const note = topics.get('ai-credits.low').build({
      event: 'ai-credits.low',
      data: { organizationId: 'studio', level: 'low', balance: 2, reference: 10 },
    });
    assert.deepEqual(
      [note.organizationId, note.recipients, note.link, note.tone, topics.get('ai-credits.low').on],
      [
        'studio',
        'organization-managers',
        '/settings/ai-credits',
        'warning',
        { event: 'ai-credits.low' },
      ],
    );

    // Packs are billing items; a paid one adds its credits once, however often billing reports it.
    assert.deepEqual(
      items.map(([id, name, amount, plugin]) => [id, name, amount, plugin]),
      [
        ['ai-credits.small', '2,000 AI credits', 1000, 'ai-credits'],
        ['ai-credits.medium', '10,000 AI credits', 4500, 'ai-credits'],
        ['ai-credits.large', '50,000 AI credits', 20000, 'ai-credits'],
      ],
    );
    const paid = {
      provider: 'fake',
      reference: 'cs_1',
      organizationId: 'studio',
      item: 'ai-credits.small',
      quantity: 1,
      buyerId: 'ada',
    };
    await purchased(paid);
    await purchased(paid);
    await purchased({ ...paid, reference: 'cs_2', item: 'other.thing' });
    assert.equal(await book.balance('studio'), 2000);
    assert.deepEqual(await book.buy(ada, { pack: 'small' }), {
      url: 'https://pay.example/credits',
    });
    assert.deepEqual(bought, [
      ['studio', { item: 'ai-credits.small', path: '/settings/ai-credits' }],
    ]);
    await assert.rejects(book.buy(ada, { pack: 'huge' }), reason('AI_CREDITS_NO_PACK', 400));
    assert.deepEqual(await book.confirm(ada, { session: 'cs_test_paid' }), { handled: true });
    selling = false;
    assert.equal(book.packs().available, false);
    await assert.rejects(book.buy(ada, { pack: 'small' }), reason('AI_CREDITS_NO_SALE', 409));
    selling = true;

    // What the page shows: used today, the credits added with who added them.
    let overview = await book.overview(ada);
    assert.deepEqual(
      [
        overview.balance,
        overview.level,
        overview.reference,
        overview.usedToday,
        overview.canManage,
      ],
      [2000, 'ok', 2000, 10, true],
    );
    assert.deepEqual(
      overview.entries.map((entry) => [
        entry.kind,
        entry.credits,
        entry.actor?.name ?? null,
        entry.note,
      ]),
      [
        ['purchase', 2000, 'Ada', ''],
        ['grant', 10, null, 'Starter credits'],
      ],
    );
    assert.equal(overview.usage.length, 30);
    assert.equal(overview.usage.at(-1).credits, 10);

    // Monthly limits: a default for everyone, one person's own, and a place's.
    const { renews } = monthOf(runtime.services.ai.models.dayOf(Date.now()));
    await book.setLimit(ada, { scope: 'person', target: 'ada', credits: null });
    await book.setLimit(ada, { scope: 'person-default', credits: 3 });
    await ask(bob);
    await ask(bob);
    await assert.rejects(
      ask(bob),
      (error) =>
        reason('AI_CREDITS_PERSON_LIMIT', 403)(error) && error.message.includes(renewalDay(renews)),
    );
    await ask(ada); // ada has no limit of her own: the default does not count for her.
    // Work without a person is never held by a person's limit.
    await book.admit(
      {
        ownerId: 'studio',
        personId: 'system:digest',
        feature: 'digest',
        place: '',
        provider: 'openai',
        model: 'small-model',
      },
      bob,
    );
    await book.setLimit(ada, { scope: 'person', target: 'bob', credits: 'default' });
    let limits = await book.limitsOverview(ada);
    assert.deepEqual(
      limits.people.map((row) => [row.name, row.used, row.limit, row.own]),
      [
        ['Ada', 12, null, true],
        ['Bob', 4, 3, false],
      ],
    );
    assert.deepEqual([limits.person, limits.places, limits.placeLabel], [3, [], '']);
    await assert.rejects(
      book.setLimit(ada, { scope: 'person', target: 'stranger', credits: 5 }),
      (error) => error.status === 404,
    );
    await assert.rejects(
      book.setLimit(ada, { scope: 'person-default', credits: 1.5 }),
      (error) => error.status === 400,
    );
    await assert.rejects(
      book.setLimit(ada, { scope: 'place', target: 'blog', credits: 5 }),
      (error) => error.status === 404,
    );
    // The app names its places; a place's limit holds everyone working there.
    const unname = book.addPlaces({
      label: 'Workspaces',
      noun: 'workspace',
      list: async () => [{ id: 'blog', name: 'Blog' }],
    });
    await book.setLimit(ada, { scope: 'place', target: 'blog', credits: 3 });
    await ask(ada, { place: 'blog' });
    await ask(ada, { place: 'blog' });
    await assert.rejects(
      ask(ada, { place: 'blog' }),
      (error) =>
        reason('AI_CREDITS_PLACE_LIMIT', 403)(error) &&
        /This workspace has used/.test(error.message),
    );
    limits = await book.limitsOverview(ada);
    assert.deepEqual(
      [limits.placeLabel, limits.places.map((row) => [row.name, row.used, row.limit])],
      ['Workspaces', [['Blog', 4, 3]]],
    );
    const meter = await book.meter(bob, { place: 'blog' });
    assert.deepEqual(
      [meter.person, meter.place, meter.organization.level, meter.renews],
      [{ used: 4, limit: 3 }, { used: 4, limit: 3 }, 'ok', renews],
    );
    unname();

    // Other plugins wrap the decisions; removing a step restores the default.
    const double = book.onPrice('test.double', async (call, next) => 2 * (await next()));
    const before = await book.balance('studio');
    await ask(ada);
    assert.equal(before - (await book.balance('studio')), 4);
    double();
    const quiet = book.onAllow('test.quiet', (question, next) =>
      question.feature === 'night'
        ? { ok: false, code: 'QUIET', message: 'Not at night.' }
        : next(),
    );
    await assert.rejects(ask(ada, { feature: 'night' }), reason('QUIET', 403));
    quiet();
    assert.throws(() => book.onAllow('ai-credits.limits', () => ({ ok: true })), /twice/);

    // A plan grants its own credits once.
    const agency = person('ada', 'agency');
    await ask(agency);
    await ask(agency);
    overview = await book.overview(agency);
    assert.deepEqual(
      [overview.balance, overview.entries.map((entry) => [entry.kind, entry.credits, entry.note])],
      [996, [['grant', 1000, 'Plan Team']]],
    );
    // An organization that never asked sees its starter credits, never "used up"; a plan that
    // states no amount of its own grants nothing more than those.
    overview = await book.overview(person('ada', 'fresh'));
    assert.deepEqual([overview.balance, overview.level, overview.entries.length], [10, 'ok', 1]);
    overview = await book.overview(person('ada', 'loner'));
    assert.deepEqual(
      overview.entries.map((entry) => [entry.kind, entry.credits, entry.note]),
      [['grant', 10, 'Starter credits']],
    );
    await book.idle();
  } finally {
    dispose?.();
    await new Promise((done) => model.close(done));
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_URL;
    await rm(root, { recursive: true, force: true });
  }
});
