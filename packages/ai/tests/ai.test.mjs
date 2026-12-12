import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { OperationError } from '@bitakit/core/server';
import { defineDatabase } from '@bitakit/data/server';
import { chooseModel, offeredModels, tokensOf, usagePeriod, usageSeries } from '../dist/index.js';
import models from '../dist/server/services/models.js';

const here = dirname(fileURLToPath(import.meta.url));
const person = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user, email: `${user}@example.com` },
    organization: { id: organization },
    member: null,
    can: async () => true,
  });
const reason = (code, status) => (error) => error.reason === code && error.status === status;
const all = [
  { id: 'small', label: 'Small' },
  { id: 'large', label: 'Large' },
];

test('the models an organization offers and the one a request uses', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/ai.zmodel'), 'utf8');
  assert.match(model, /model AiCall \{[^}]*@@owner\(ownerId\)/);
  assert.deepEqual(offeredModels(all, ['large', 'gone']), [all[1]]);
  assert.deepEqual(offeredModels(all, ['gone']), all);
  assert.deepEqual(offeredModels(all, 'large'), all);
  const offered = [all[1]];
  assert.equal(chooseModel({ asked: 'small', appDefault: 'small', offered }), 'large');
  assert.equal(
    chooseModel({ asked: 'large', organizationDefault: 'x', appDefault: 'small', offered: all }),
    'large',
  );
  assert.equal(
    chooseModel({ organizationDefault: 'large', appDefault: 'small', offered: all }),
    'large',
  );
  assert.equal(chooseModel({ appDefault: 'gone', offered: all }), 'small');
  assert.deepEqual(
    tokensOf({
      inputTokens: 10.4,
      outputTokens: -3,
      inputTokenDetails: { cacheReadTokens: 50 },
      outputTokenDetails: { reasoningTokens: 7 },
    }),
    { inputTokens: 10, outputTokens: 0, cachedTokens: 10, reasoningTokens: 0 },
  );
  const now = Date.parse('2026-03-02T23:30:00Z');
  assert.deepEqual(usagePeriod('today', now, 'Europe/Berlin').days, ['2026-03-03']);
  assert.deepEqual(usagePeriod('last-month', now).days.length, 28);
  assert.equal(usagePeriod('12m', now).granularity, 'month');
  assert.deepEqual(
    usageSeries(
      ['2026-02-28', '2026-03-01'],
      [{ day: '2026-03-01', calls: 2, inputTokens: 5, outputTokens: 1 }],
      'month',
    ).map((slot) => [slot.start, slot.calls]),
    [
      ['2026-02', 0],
      ['2026-03', 2],
    ],
  );
});

test('a call passes the gates, is recorded once with its tokens and shows in the report', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-ai-'));
  let failing = false;
  const model = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      response.setHeader('content-type', 'application/json');
      if (failing) {
        response.statusCode = 400; // not retried, so the test stays quick
        response.end(JSON.stringify({ error: { message: 'down' } }));
        return;
      }
      response.end(
        JSON.stringify({
          id: 'chatcmpl-1',
          object: 'chat.completion',
          created: 1,
          model: JSON.parse(body).model,
          choices: [
            { index: 0, message: { role: 'assistant', content: 'Hello' }, finish_reason: 'stop' },
          ],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 30,
            total_tokens: 150,
            prompt_tokens_details: { cached_tokens: 20 },
          },
        }),
      );
    });
  });
  await new Promise((done) => model.listen(0, '127.0.0.1', done));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ai-test',
        type: 'module',
        bitakit: { id: 'ai-test', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/ai.zmodel'),
      join(root, 'src/server/models/ai.zmodel'),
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
        definePlugin({ id: 'ai', services: { models } }),
      ],
      configOverrides: { ai: { models: all, default: 'small', perMinute: 4 } },
    });
    dispose = runtime.mount();
    await runtime.ready;
    const ai = runtime.services.ai.models;
    const ada = person('ada', 'studio');

    // Without a key nothing is connected and no call starts.
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENAI_API_KEY;
    assert.equal(ai.connection(), null);
    await assert.rejects(ai.text(ada, { prompt: 'Hi' }), reason('AI_OFF', 409));
    process.env.OPENAI_API_KEY = 'test-key';
    process.env.OPENAI_API_URL = `http://127.0.0.1:${model.address().port}/v1`;
    assert.deepEqual(ai.connection(), { provider: 'openai', models: all, default: 'small' });

    // A gate refuses with its own reason; every call it lets through is recorded once.
    const heard = [];
    const quiet = ai.addGate({
      id: 'quiet',
      check(question, ctx) {
        if (question.feature === 'night')
          throw new OperationError('FORBIDDEN', 'Not at night.', { reason: 'QUIET' });
        assert.equal(ctx.user.id, 'ada');
      },
    });
    assert.throws(() => ai.addGate({ id: 'quiet', check() {} }), /twice/);
    const stop = ai.onUsed((call) => heard.push([call.model, call.inputTokens, call.cachedTokens]));
    await assert.rejects(ai.text(ada, { prompt: 'Hi', feature: 'night' }), reason('QUIET', 403));
    const first = await ai.text(ada, {
      prompt: 'Hi',
      feature: 'notes',
      place: 'blog',
      model: 'large',
    });
    assert.equal(first.text, 'Hello');
    assert.deepEqual(
      [
        first.call.model,
        first.call.feature,
        first.call.place,
        first.call.inputTokens,
        first.call.outputTokens,
      ],
      ['large', 'notes', 'blog', 120, 30],
    );
    await ai.text(ada, { prompt: 'Hi' });
    assert.deepEqual(heard, [
      ['large', 120, 20],
      ['small', 120, 20],
    ]);
    quiet();
    stop();

    // A provider that fails is one plain message; too many calls in a minute wait.
    failing = true;
    await assert.rejects(ai.text(ada, { prompt: 'Hi' }), reason('AI_PROVIDER', 503));
    failing = false;
    await assert.rejects(ai.text(ada, { prompt: 'Hi' }), reason('AI_RATE_LIMITED', 429));

    const report = await ai.report(ada, { range: '7d' });
    assert.deepEqual(
      [
        report.totals.calls,
        report.totals.inputTokens,
        report.totals.cachedTokens,
        report.totals.people,
      ],
      [2, 240, 40, 1],
    );
    // Each row carries the name the app gave the model, beside its id.
    assert.deepEqual(report.models.map((row) => [row.model, row.label, row.calls]).sort(), [
      ['large', 'Large', 1],
      ['small', 'Small', 1],
    ]);
    assert.deepEqual(
      report.places.map((row) => [row.id, row.name, row.calls]),
      [['blog', '', 1]],
    );
    // The app names its places: the usage shows the names and the heading.
    const named = ai.addPlaces({
      label: 'Projects',
      list: async () => [{ id: 'blog', name: 'The blog' }],
    });
    assert.throws(() => ai.addPlaces({ label: 'Twice', list: async () => [] }), /named twice/);
    const withNames = await ai.report(ada, { range: '7d' });
    assert.deepEqual(
      [withNames.placeLabel, withNames.places.map((row) => [row.id, row.name])],
      ['Projects', [['blog', 'The blog']]],
    );
    named();
    assert.equal(report.series.length, 7);
    assert.equal(report.series.at(-1).calls, 2);
    assert.deepEqual(
      await ai.report(person('bob', 'other'), { range: '7d' }).then((r) => r.totals.calls),
      0,
    );
  } finally {
    dispose?.();
    await new Promise((done) => model.close(done));
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_URL;
    await rm(root, { recursive: true, force: true });
  }
});

test('people’s names are asked of the app’s sign-in, not read from its tables', async () => {
  const { defineService } = await import('@bitakit/core');
  const { peopleNames } = await import('../dist/index.js');
  const asked = [];
  const everyone = [
    { id: 'ada', name: 'Ada', image: 'https://example.com/ada.png', email: 'ada@example.com' },
    { id: 'bob', name: '' },
  ];
  const signIn = defineService(
    () => ({
      async members(organizationId, ids) {
        asked.push([organizationId, ids ? [...ids] : 'all']);
        return organizationId === 'studio'
          ? everyone.filter((person) => !ids || ids.includes(person.id))
          : [];
      },
    }),
    { exposeAs: 'organizationPeople' },
  );
  const forbidden = {
    member: {
      findMany() {
        throw new Error('The sign-in tables are not read where the sign-in answers.');
      },
    },
    user: { findMany: async () => [] },
  };
  const runtime = createRuntime({
    plugins: [definePlugin({ id: 'sign-in', services: { directory: signIn } })],
  });
  const dispose = runtime.mount();
  try {
    await runtime.ready;
    // Only members come back: a stranger's id names nobody; a person without a name has ''.
    assert.deepEqual(
      [...(await peopleNames(runtime.services, 'studio', ['ada', 'zed'], forbidden))],
      [['ada', { name: 'Ada', image: 'https://example.com/ada.png' }]],
    );
    assert.deepEqual(
      [...(await peopleNames(runtime.services, 'studio', undefined, forbidden))].map(
        ([id, person]) => [id, person.name, person.image],
      ),
      [
        ['ada', 'Ada', 'https://example.com/ada.png'],
        ['bob', '', null],
      ],
    );
    assert.equal((await peopleNames(runtime.services, 'other', ['ada'], forbidden)).size, 0);
    // No ids, nobody asked.
    assert.equal((await peopleNames(runtime.services, 'studio', [], forbidden)).size, 0);
    assert.deepEqual(asked, [
      ['studio', ['ada', 'zed']],
      ['studio', 'all'],
      ['other', ['ada']],
    ]);
  } finally {
    dispose?.();
  }

  // An app whose sign-in does not answer yet: the tables, as before (for one more release).
  const bare = createRuntime({ plugins: [] });
  const stop = bare.mount();
  try {
    await bare.ready;
    const tables = {
      member: { findMany: async () => [{ userId: 'ada' }] },
      user: { findMany: async () => [{ id: 'ada', name: 'Ada', image: null }] },
    };
    assert.deepEqual(
      [...(await peopleNames(bare.services, 'studio', ['ada'], tables))],
      [['ada', { name: 'Ada', image: null }]],
    );
    assert.equal((await peopleNames(bare.services, 'studio', ['ada'])).size, 0);
  } finally {
    stop?.();
  }
});
