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
import store from '../dist/server/services/store.js';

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

/** The plugin's tables in a fresh database (by `bitakit-data migrate`), then the store on a server runtime. */
async function scenario({ env = '', dialect }) {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-server-settings-store-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'settings-store-test',
        type: 'module',
        bitakit: { id: 'server-settings', plugin: './plugin' },
      }),
    );
    if (env) await writeFile(join(root, '.env'), env);
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/setting.zmodel'),
      join(root, 'src/server/models/setting.zmodel'),
    );
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: { database: defineDatabase(schema, await dialect(root)) },
        }),
        definePlugin({ id: 'server-settings', services: { store } }),
      ],
    });
    dispose = runtime.mount();
    const settings = runtime.services['server-settings'].store;
    const data = runtime.services.host.database;
    const alice = request('alice', 'studio');
    const bob = request('bob', 'studio');
    const carol = request('carol', 'agency');

    await settings.save(alice, 'user', 'demo.colour', 'blue');
    await settings.save(alice, 'user', 'demo.size', { width: 3 });
    await settings.save(alice, 'organization', 'demo.colour', 'green');
    assert.deepEqual(
      await settings.load(alice, 'user', ['demo.colour', 'demo.size', 'demo.none']),
      {
        'demo.colour': 'blue',
        'demo.size': { width: 3 },
      },
    );
    // The same key of another person and of the organization is another value.
    assert.deepEqual(await settings.load(bob, 'user', ['demo.colour']), {});
    assert.deepEqual(await settings.load(alice, 'organization', ['demo.colour']), {
      'demo.colour': 'green',
    });
    // Everyone in the organization reads its value; another organization has its own.
    assert.deepEqual(await settings.load(bob, 'organization', ['demo.colour']), {
      'demo.colour': 'green',
    });
    assert.deepEqual(await settings.load(carol, 'organization', ['demo.colour']), {});
    await settings.save(carol, 'organization', 'demo.colour', 'pink');
    assert.deepEqual(await settings.load(alice, 'organization', ['demo.colour']), {
      'demo.colour': 'green',
    });
    // The store never names a holder: the row got its person or organization from the request.
    assert.deepEqual(
      (await data.trusted.organizationSetting.findMany({ orderBy: { ownerId: 'asc' } })).map(
        (row) => [row.ownerId, row.value, row.updatedBy],
      ),
      [
        ['agency', '"pink"', 'carol'],
        ['studio', '"green"', 'alice'],
      ],
    );
    // A person without an active organization has their own values and no organization's.
    const dave = request('dave');
    await settings.save(dave, 'user', 'demo.colour', 'grey');
    assert.deepEqual(await settings.load(dave, 'organization', ['demo.colour']), {});
    await assert.rejects(settings.save(dave, 'organization', 'demo.colour', 'grey'));
    assert.equal(await settings.reset(dave, 'organization', 'demo.colour'), false);

    await settings.save(alice, 'user', 'demo.colour', 'red');
    assert.deepEqual(await settings.load(alice, 'user', ['demo.colour']), {
      'demo.colour': 'red',
    });
    // First saves of one key that arrive together end as one row with one of the values.
    const eve = request('eve', 'studio');
    await Promise.all(
      Array.from({ length: 8 }, (_, index) => settings.save(eve, 'user', 'demo.count', index)),
    );
    const rows = await data.trusted.userSetting.findMany({
      where: { userId: 'eve', key: 'demo.count' },
    });
    assert.equal(rows.length, 1);
    assert.ok([0, 1, 2, 3, 4, 5, 6, 7].includes(JSON.parse(rows[0].value)));
    // Several people at once, for trusted server code that decides for a group.
    await settings.save(bob, 'user', 'demo.colour', 'yellow');
    assert.deepEqual(
      Object.fromEntries(
        await settings.values('user', ['alice', 'bob', 'nobody'], ['demo.colour']),
      ),
      { alice: { 'demo.colour': 'red' }, bob: { 'demo.colour': 'yellow' } },
    );
    assert.deepEqual(
      Object.fromEntries(
        await settings.values('organization', ['studio', 'agency'], ['demo.colour']),
      ),
      { studio: { 'demo.colour': 'green' }, agency: { 'demo.colour': 'pink' } },
    );
    // Both say whether anything changed, for an app that records changes.
    assert.equal(await settings.save(bob, 'user', 'demo.colour', 'yellow'), false);
    assert.equal(await settings.save(bob, 'user', 'demo.colour', 'black'), true);
    assert.equal(await settings.save(bob, 'organization', 'demo.colour', 'green'), false);
    assert.equal(await settings.save(bob, 'organization', 'demo.colour', 'teal'), true);
    assert.equal(
      (await data.trusted.organizationSetting.findFirst({ where: { ownerId: 'studio' } }))
        .updatedBy,
      'bob',
    );
    assert.equal(await settings.reset(bob, 'user', 'demo.colour'), true);
    assert.equal(await settings.reset(bob, 'user', 'demo.colour'), false);
    // A reset reaches only the request's own value.
    assert.equal(await settings.reset(carol, 'organization', 'demo.colour'), true);
    assert.deepEqual(await settings.load(bob, 'organization', ['demo.colour']), {
      'demo.colour': 'teal',
    });
    await settings.reset(alice, 'user', 'demo.colour');
    assert.deepEqual(await settings.load(alice, 'user', ['demo.colour']), {});
    await assert.rejects(
      settings.save(alice, 'user', 'demo.big', 'x'.repeat(20_000)),
      /at most 16384 bytes/,
    );
    // When a person or an organization goes, their settings go; everybody else's stay.
    assert.deepEqual(await data.removePerson('alice'), { UserSetting: 1 });
    assert.deepEqual(await data.removeOwner('studio'), { OrganizationSetting: 1 });
    assert.equal(await data.trusted.userSetting.count(), 2);
    assert.equal(await data.trusted.organizationSetting.count(), 0);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
}

test('the store keeps each person’s and each organization’s values apart in a SQLite file', async () => {
  const { sqlite } = await import('@bitakit/data/sqlite');
  await scenario({ dialect: (root) => sqlite({ file: join(root, '.data/app.db') }) });
});

test(
  'the same on PostgreSQL, where first saves really compete',
  { skip: postgresUrl ? false : 'set BITAKIT_DATA_POSTGRES_URL to run it' },
  async () => {
    const { Client } = require('pg');
    const { postgres } = await import('@bitakit/data/postgres');
    const name = `bitakit_settings_${randomBytes(6).toString('hex')}`;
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
