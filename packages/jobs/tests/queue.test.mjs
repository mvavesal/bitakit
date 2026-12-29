import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { defineJob, discoverJobs, GiveUp } from '../dist/index.js';
import serverPlugin from '../dist/server.js';
import { backoffMs, JobEngine } from '../dist/server/engine.js';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// A PostgreSQL server for the second test (see packages/data/tests/migrate.test.mjs).
const postgresUrl = process.env.BITAKIT_DATA_POSTGRES_URL;

/** A request as an operation gets it (`ctx`): who is signed in and their active organization. */
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });
const minute = 60_000;

async function scenario({ env = '', dialect }) {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-jobs-'));
  const disposers = [];
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'jobs-test',
        type: 'module',
        bitakit: { id: 'jobs', plugin: './plugin' },
      }),
    );
    if (env) await writeFile(join(root, '.env'), env);
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/job.zmodel'),
      join(root, 'src/server/models/job.zmodel'),
    );
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const connection = await dialect(root);

    // What the test's jobs did, and how they are told to behave.
    const ran = [];
    const failures = new Map();
    const down = new Set();
    const remind = defineJob({
      input: {
        parse(value) {
          if (typeof value?.note !== 'string') throw new Error('note is required');
          return value;
        },
      },
      execute({ input, job }) {
        ran.push({ note: input.note, attempt: job.attempt, owner: job.owner, id: job.id });
        if (input.note === 'gone') throw new GiveUp('The note was removed.');
        const left = failures.get(input.note) ?? 0;
        if (left > 0) {
          failures.set(input.note, left - 1);
          throw new Error(`Not yet: ${input.note}`);
        }
      },
    });
    const deliver = defineJob({
      retry: { attempts: 3, delayMs: 1_000, factor: 2, capMs: 5_000 },
      execute({ input }) {
        ran.push({ to: input.to, text: input.text });
        if (down.has(input.to)) throw new Error(`${input.to} is down`);
      },
    });
    // Work that takes a while and stops when it is told to: `long` says so, `slow` does not.
    const work = ({ input, signal }) =>
      new Promise((done, failed) => {
        ran.push(input.note);
        const timer = setTimeout(done, input.takes);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          failed(signal.reason);
        });
      });
    const files = [
      { value: remind, path: 'remind', source: 'server/contributions/jobs/remind.ts' },
      { value: deliver, path: 'deliver', source: 'server/contributions/jobs/deliver.ts' },
      {
        value: defineJob({ long: true, execute: work }),
        path: 'long',
        source: 'server/contributions/jobs/long.ts',
      },
      {
        value: defineJob({ execute: work }),
        path: 'slow',
        source: 'server/contributions/jobs/slow.ts',
      },
    ];
    const start = (options = { timer: false }) => {
      const runtime = createRuntime({
        plugins: [
          definePlugin({
            id: 'host',
            services: { database: defineDatabase(schema, connection) },
          }),
          serverPlugin(),
          definePlugin({ id: 'notes', contributions: { jobs: discoverJobs(files, 'notes') } }),
        ],
        configOverrides: { jobs: options },
      });
      const dispose = runtime.mount();
      disposers.push(dispose);
      return { runtime, dispose, queue: runtime.services.jobs.queue };
    };
    let { runtime, dispose, queue } = start();
    let data = runtime.services.host.database;
    const rows = () => data.trusted.job;
    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');
    const one = async (where) => (await rows().findMany({ where }))[0];
    /** An engine of its own with the same two jobs, so a test can say what time it is. */
    const known = new Map(
      discoverJobs(files, 'notes').map(({ id, definition }) => [id, { definition, owner: {} }]),
    );
    const worker = (name, leaseMs = minute, table = rows) =>
      new JobEngine(table, known, name, new AbortController().signal, {
        leaseMs,
        batch: 20,
        parallel: 8,
      });
    const engine = worker('test-worker');
    const t0 = new Date(Date.now() + 1_000);
    const at = (ms) => () => new Date(t0.getTime() + ms);

    // 1. A job is kept with the change it belongs to, or not at all.
    await assert.rejects(
      data.as(alice).$transaction(async (tx) => {
        await queue.add(tx, 'notes.remind', { note: 'undone' });
        throw new Error('undo');
      }),
      /undo/,
    );
    assert.equal(await rows().count(), 0);
    const firstId = await data
      .as(alice)
      .$transaction((tx) => queue.add(tx, 'notes.remind', { note: 'a' }, { key: 'note-a' }));
    const stored = await one({ id: firstId });
    assert.deepEqual(
      [stored.ownerId, stored.name, stored.key, stored.status, stored.attempts, stored.maxAttempts],
      ['studio', 'notes.remind', 'note-a', 'pending', 0, 10],
    );
    // Another organization's request does not see it; a request without one cannot add.
    assert.equal(await data.as(carol).job.count(), 0);
    await assert.rejects(queue.add(data.as(request('dave')), 'notes.remind', { note: 'x' }));
    assert.equal(await queue.kick(), 1);
    assert.deepEqual(ran.splice(0), [{ note: 'a', attempt: 1, owner: 'studio', id: firstId }]);
    const done = await one({ id: firstId });
    assert.deepEqual([done.status, done.attempts, done.lastError], ['done', 1, null]);
    assert.ok(done.finishedAt instanceof Date);
    assert.equal(await queue.kick(), 0);

    // 2. A failed try waits and is tried again; the wait grows.
    failures.set('b', 2);
    const second = await queue.add(data.as(alice), 'notes.remind', { note: 'b' });
    assert.equal(await engine.drain(at(0)), 1);
    let row = await one({ id: second });
    assert.deepEqual([row.status, row.attempts, row.lastError], ['pending', 1, 'Not yet: b']);
    let wait = row.nextAttemptAt.getTime() - t0.getTime();
    assert.ok(wait >= 4_000 && wait <= 6_000, `first wait ${wait}`);
    assert.equal(await engine.drain(at(0)), 0);
    assert.equal(await engine.drain(at(7_000)), 1);
    row = await one({ id: second });
    wait = row.nextAttemptAt.getTime() - t0.getTime() - 7_000;
    assert.ok(wait >= 8_000 && wait <= 12_000, `second wait ${wait}`);
    assert.equal(await engine.drain(at(minute)), 1);
    row = await one({ id: second });
    assert.deepEqual([row.status, row.attempts, row.lastError], ['done', 3, null]);
    assert.deepEqual(
      ran.splice(0).map((entry) => entry.attempt),
      [1, 2, 3],
    );

    // 3. After its last try a job is dead; GiveUp and an input that does not fit end it at once.
    failures.set('c', 99);
    const third = await queue.add(data.as(alice), 'notes.remind', { note: 'c' }, { attempts: 2 });
    await engine.drain(at(minute));
    await engine.drain(at(2 * minute));
    await engine.drain(at(3 * minute));
    row = await one({ id: third });
    assert.deepEqual([row.status, row.attempts, row.lastError], ['dead', 2, 'Not yet: c']);
    const gone = await queue.add(data.as(alice), 'notes.remind', { note: 'gone' });
    const wrong = await queue.add(data.as(alice), 'notes.remind', { wrong: true });
    await engine.drain(at(3 * minute));
    row = await one({ id: gone });
    assert.deepEqual(
      [row.status, row.attempts, row.lastError],
      ['dead', 1, 'The note was removed.'],
    );
    row = await one({ id: wrong });
    assert.deepEqual([row.status, row.attempts], ['dead', 1]);
    assert.match(row.lastError, /^The input does not fit: note is required/);
    ran.length = 0;

    // 4. Work that may be asked for twice is added once. A job nobody runs is left alone.
    assert.equal(await queue.addOnce(data.as(alice), 'notes.remind', 'once', { note: 'd' }), true);
    assert.equal(await queue.addOnce(data.as(alice), 'notes.remind', 'once', { note: 'd' }), false);
    // The same key for another owner is another job; trusted code names the owner itself.
    assert.equal(
      await queue.addOnce(data.trusted, 'notes.remind', 'once', { note: 'e' }, { owner: 'agency' }),
      true,
    );
    await assert.rejects(queue.add(data.as(alice), 'notes.remind', { note: 'd' }, { key: 'once' }));
    const orphan = await queue.add(data.trusted, 'gone.plugin', { any: 1 }, { owner: 'studio' });
    assert.equal(await engine.drain(at(3 * minute)), 2);
    assert.deepEqual(
      ran
        .splice(0)
        .map((entry) => `${entry.owner}:${entry.note}`)
        .sort(),
      ['agency:e', 'studio:d'],
    );
    row = await one({ id: orphan });
    assert.deepEqual([row.status, row.attempts], ['pending', 0]);

    // 5. A worker that died leaves a lease that runs out; then the job is due again.
    const taken = await queue.add(data.as(alice), 'notes.remind', { note: 'f' });
    await rows().updateMany({
      where: { id: taken },
      data: { leaseOwner: 'dead-worker', leaseUntil: at(4 * minute)(), attempts: 1 },
    });
    assert.equal(await engine.drain(at(3 * minute)), 0);
    assert.equal(await engine.drain(at(4 * minute + 1_000)), 1);
    assert.deepEqual(
      ran.splice(0).map((entry) => [entry.note, entry.attempt]),
      [['f', 2]],
    );
    // Two workers that look at the same moment run each job once.
    for (let index = 0; index < 12; index++)
      await queue.add(data.as(alice), 'notes.remind', { note: `many-${index}` });
    const both = await Promise.all([
      worker('worker-1').drain(at(5 * minute)),
      worker('worker-2').drain(at(5 * minute)),
    ]);
    assert.equal(both[0] + both[1], 12);
    assert.deepEqual(
      ran
        .splice(0)
        .map((entry) => entry.note)
        .sort(),
      Array.from({ length: 12 }, (_, index) => `many-${index}`).sort(),
    );

    // A long job stays its worker's while it runs; any other one that takes longer than the lease
    // is started a second time.
    const pause = (ms) => new Promise((done) => setTimeout(done, ms));
    const long = await queue.add(
      data.as(alice),
      'notes.long',
      { note: 'long', takes: 2_600 },
      { lane: 'long' },
    );
    await queue.add(data.as(alice), 'notes.slow', { note: 'slow', takes: 1_500 }, { lane: 'slow' });
    const looks = [worker('first', 1_200).drain()];
    while (looks.length < 26) {
      await pause(100);
      looks.push(worker('second', 1_200).drain());
    }
    await Promise.all(looks);
    assert.equal(ran.filter((note) => note === 'long').length, 1);
    assert.ok(ran.filter((note) => note === 'slow').length > 1);
    ran.length = 0;
    row = await one({ id: long });
    assert.deepEqual([row.status, row.attempts, row.leaseUntil], ['done', 1, null]);
    // Started twice in one process, a job that is not long is over with the first one's end.
    const twice = await queue.add(data.as(alice), 'notes.slow', { note: 'twice', takes: 900 });
    const same = [worker('same', 600).drain(), pause(700).then(() => worker('same', 600).drain())];
    await same[0];
    row = await one({ id: twice });
    assert.deepEqual([row.status, row.attempts], ['done', 2]);
    await same[1];
    ran.length = 0;
    // A worker that stood still for so long that its long job was started again, even in its own
    // process, stops and leaves the row to the newer try.
    let writes = 0;
    const counted = () =>
      new Proxy(rows(), {
        get(table, name) {
          if (name === 'updateMany') writes++;
          return table[name].bind(table);
        },
      });
    const given = await queue.add(data.as(alice), 'notes.long', { note: 'given', takes: 9_000 });
    const still = worker('still', 300, counted).drain();
    while (!ran.length) await pause(20);
    await rows().updateMany({
      where: { id: given },
      data: { leaseUntil: at(9 * minute)(), attempts: 2 },
    });
    const since = Date.now();
    assert.equal(await still, 1);
    assert.ok(Date.now() - since < 4_000, 'it stopped long before its work was over');
    row = await one({ id: given });
    assert.deepEqual([row.status, row.leaseOwner, row.attempts], ['pending', 'still', 2]);
    assert.equal(row.leaseUntil.getTime(), at(9 * minute)().getTime());
    // A job that is over is not held any more.
    const written = writes;
    await pause(300);
    assert.equal(writes, written);
    await rows().deleteMany({ where: { id: given } });
    ran.length = 0;

    // 6. Lanes: one after another inside a lane; a lane that fails holds up nobody else.
    down.add('x');
    const lanes = {};
    for (const [to, text] of [
      ['x', '1'],
      ['x', '2'],
      ['y', '1'],
      ['y', '2'],
    ])
      lanes[to + text] = await queue.add(
        data.as(alice),
        'notes.deliver',
        { to, text },
        { lane: `to:${to}`, runAt: at(5 * minute + Number(text))() },
      );
    assert.equal((await one({ id: lanes.x1 })).maxAttempts, 3);
    assert.equal(await engine.drain(at(6 * minute)), 3);
    const delivered = ran.splice(0).map((entry) => entry.to + entry.text);
    assert.deepEqual(
      delivered.filter((entry) => entry.startsWith('y')),
      ['y1', 'y2'],
    );
    assert.deepEqual(
      delivered.filter((entry) => entry.startsWith('x')),
      ['x1'],
    );
    // The rest of the failing lane waits with it, and no try is counted for it.
    row = await one({ id: lanes.x2 });
    assert.equal(row.attempts, 0);
    assert.ok(row.nextAttemptAt.getTime() > at(6 * minute)().getTime());
    down.delete('x');
    assert.equal(await engine.drain(at(7 * minute)), 2);
    assert.deepEqual(
      ran.splice(0).map((entry) => entry.to + entry.text),
      ['x1', 'x2'],
    );

    // 7. A job waits in the database, not in the process: a new process finds it.
    const waiting = await queue.add(
      data.as(alice),
      'notes.remind',
      { note: 'later' },
      { key: 'later' },
    );
    assert.deepEqual(await queue.waiting(['notes.remind']), [
      { name: 'notes.remind', key: 'later' },
    ]);
    dispose();
    ({ runtime, dispose, queue } = start());
    data = runtime.services.host.database;
    assert.equal(await queue.kick(), 1);
    assert.deepEqual(
      ran.splice(0).map((entry) => [entry.note, entry.id]),
      [['later', waiting]],
    );
    assert.deepEqual(await queue.waiting(['notes.remind']), []);
    assert.equal((await queue.find('notes.remind', 'later', 'studio')).status, 'done');
    assert.equal(await queue.find('notes.remind', 'later', 'agency'), null);
    // With the timer on, the worker finds a job by itself.
    dispose();
    ({ runtime, dispose, queue } = start({ timer: true, pollMs: 40, keepDays: 0 }));
    data = runtime.services.host.database;
    await queue.add(data.as(alice), 'notes.remind', { note: 'timer' });
    for (let tries = 0; tries < 100 && !ran.length; tries++)
      await new Promise((resolve) => setTimeout(resolve, 40));
    assert.deepEqual(
      ran.splice(0).map((entry) => entry.note),
      ['timer'],
    );

    // 8. Old finished jobs go; waiting and newer ones stay. An owner's jobs go with the owner.
    const dead = await rows().count({ where: { status: 'dead' } });
    const finished = await rows().count({ where: { status: 'done' } });
    assert.equal(dead, 3);
    const future = new Date(Date.now() + 24 * 3600_000);
    assert.equal(await queue.removeFinished({ done: future, dead: new Date(0) }), finished);
    assert.equal(await rows().count({ where: { status: 'dead' } }), 3);
    assert.equal(await rows().count({ where: { status: 'pending' } }), 1);
    const removed = await data.removeOwner('studio');
    assert.deepEqual(removed, { Job: 4 });
    assert.equal(await rows().count(), 0);
  } finally {
    for (const dispose of disposers.reverse()) dispose();
    await rm(root, { recursive: true, force: true });
  }
}

test('the wait after a failed try grows and stays under its cap', () => {
  const policy = { delayMs: 1_000, factor: 4, capMs: 10_000 };
  assert.equal(
    backoffMs(policy, 1, () => 0.5),
    1_000,
  );
  assert.equal(
    backoffMs(policy, 2, () => 0.5),
    4_000,
  );
  assert.equal(
    backoffMs(policy, 3, () => 0.5),
    10_000,
  );
  assert.equal(
    backoffMs(policy, 2, () => 0),
    3_200,
  );
  assert.equal(
    backoffMs(policy, 2, () => 0.999999),
    4_800,
  );
});

test('jobs are kept, tried again, taken over and cleaned up in a SQLite file', async () => {
  const { sqlite } = await import('@bitakit/data/sqlite');
  await scenario({ dialect: (root) => sqlite({ file: join(root, '.data/app.db') }) });
});

test(
  'the same on PostgreSQL, where two workers really compete',
  { skip: postgresUrl ? false : 'set BITAKIT_DATA_POSTGRES_URL to run it' },
  async () => {
    const { Client } = require('pg');
    const { postgres } = await import('@bitakit/data/postgres');
    const name = `bitakit_jobs_${randomBytes(6).toString('hex')}`;
    const admin = new Client({ connectionString: postgresUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const url = new URL(postgresUrl);
    url.pathname = `/${name}`;
    try {
      await scenario({
        env: `DATABASE_URL=${url.href}\n`,
        dialect: () => postgres({ connectionString: url.href }),
      });
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    }
  },
);
