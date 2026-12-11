import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { dayOf, lastDays, UsageMeter } from '../dist/index.js';
import meter from '../dist/server/services/meter.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });

test('the meter keeps running totals per hour and combination; a retried write never counts twice', async () => {
  const written = new Map();
  let broken = true;
  const sink = {
    write: async (row) => {
      if (broken) throw new Error('database away');
      written.set(row.id, { ...row });
    },
  };
  const usage = new UsageMeter(sink, { intervalMs: 0, maxCells: 2 });
  const noon = Date.UTC(2026, 11, 10, 12, 5);
  usage.record({ ownerId: 'studio', meter: 'api', subject: 'key:1', amount: 40 }, noon);
  usage.record(
    { ownerId: 'studio', meter: 'api', subject: 'key:1', amount: 100, outcome: 'refused' },
    noon + 60_000,
  );
  usage.record(
    { ownerId: 'studio', meter: 'api', subject: 'key:1', amount: -5, outcome: 'failed' },
    noon + 120_000,
  );
  usage.record({ ownerId: '', meter: 'api' }, noon);
  usage.record({ ownerId: 'studio', meter: 'api', subject: 'key:1' }, noon + 3_600_000);
  usage.record({ ownerId: 'agency', meter: 'api' }, noon);
  assert.equal(usage.dropped, 1, 'a third combination does not fit a meter of two');
  const quiet = console.warn;
  console.warn = () => {};
  try {
    await usage.flush(noon);
  } finally {
    console.warn = quiet;
  }
  assert.equal(written.size, 0);
  broken = false;
  await usage.flush(noon);
  await usage.flush(noon);
  const rows = [...written.values()].sort((a, b) => a.bucketStart - b.bucketStart);
  assert.deepEqual(
    rows.map((row) => [
      row.bucketStart.toISOString(),
      row.count,
      row.refused,
      row.failed,
      row.amount,
      row.largest,
    ]),
    [
      ['2026-12-10T12:00:00.000Z', 3, 1, 1, 140, 100],
      ['2026-12-10T13:00:00.000Z', 1, 0, 0, 0, 0],
    ],
  );
  assert.equal(dayOf(Date.UTC(2026, 11, 10, 23, 30), 'Europe/Berlin'), '2026-12-11');
  assert.deepEqual(lastDays(3, Date.UTC(2026, 2, 1, 12)), [
    '2026-02-27',
    '2026-02-28',
    '2026-03-01',
  ]);
});

test('usage is stored per organization: totals for a ceiling, days for a chart, old hours removed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-usage-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'usage-test',
        type: 'module',
        bitakit: { id: 'usage', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/usage.zmodel'),
      join(root, 'src/server/models/usage.zmodel'),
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
        definePlugin({ id: 'usage', services: { meter } }),
      ],
      configOverrides: { usage: { intervalMs: 0 } },
    });
    dispose = runtime.mount();
    const usage = runtime.services.usage.meter;
    assert.equal(usage.counts, 'keys');
    const now = Date.UTC(2026, 11, 10, 23, 30);
    const day = 86_400_000;
    usage.record({ ownerId: 'studio', meter: 'api', subject: 'key:1', amount: 30 }, now);
    usage.record(
      { ownerId: 'studio', meter: 'api', subject: 'key:2', amount: 70, outcome: 'refused' },
      now,
    );
    usage.record({ ownerId: 'studio', meter: 'api', subject: 'key:1', amount: 10 }, now - day);
    usage.record({ ownerId: 'studio', meter: 'notes.shared' }, now);
    usage.record({ ownerId: 'studio', meter: 'api' }, now - 500 * day);
    usage.record({ ownerId: 'agency', meter: 'api', amount: 5 }, now);
    await usage.flush(now);

    assert.deepEqual(await usage.total('studio', 'api', new Date(now - 2 * day)), {
      count: 3,
      refused: 1,
      failed: 0,
      amount: 110,
    });
    assert.deepEqual(await usage.total('studio', 'api', new Date(now - 3_600_000)), {
      count: 2,
      refused: 1,
      failed: 0,
      amount: 100,
    });
    assert.deepEqual(await usage.total('nobody', 'api', new Date(0)), {
      count: 0,
      refused: 0,
      failed: 0,
      amount: 0,
    });

    // A request sees only its organization, by the days of its time zone (23:30 UTC is the next day in Berlin).
    const studio = await usage.days(
      request('ada', 'studio'),
      { days: 3, zone: 'Europe/Berlin' },
      now,
    );
    assert.deepEqual(
      studio.meters.map((item) => [
        item.meter,
        item.days.map((d) => [d.day, d.count, d.amount]),
        item.total.count,
      ]),
      [
        [
          'api',
          [
            ['2026-12-09', 0, 0],
            ['2026-12-10', 1, 10],
            ['2026-12-11', 2, 100],
          ],
          3,
        ],
        [
          'notes.shared',
          [
            ['2026-12-09', 0, 0],
            ['2026-12-10', 0, 0],
            ['2026-12-11', 1, 0],
          ],
          1,
        ],
      ],
    );
    const agency = await usage.days(request('carol', 'agency'), { meter: 'api', days: 1 }, now);
    assert.deepEqual(
      agency.meters.map((item) => [item.meter, item.total]),
      [['api', { count: 1, refused: 0, failed: 0, amount: 5 }]],
    );
    assert.deepEqual((await usage.days(request('eve'), { days: 1 }, now)).meters, []);
    await assert.rejects(
      usage.days(request('ada', 'studio'), { zone: 'Mars/Olympus' }, now),
      (error) => error.reason === 'USAGE_ZONE',
    );

    assert.equal(await usage.cleanup(400, now), 1);
    assert.equal((await usage.total('studio', 'api', new Date(0))).count, 3);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
