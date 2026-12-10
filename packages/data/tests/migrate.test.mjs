import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isStop, migrate } from '../migrate.mjs';

const require = createRequire(import.meta.url);
// A PostgreSQL server for the second test, for example a throwaway container:
// BITAKIT_DATA_POSTGRES_URL=postgresql://postgres:<password>@127.0.0.1:<port>/postgres
// Each run creates its own database there and drops it again.
const postgresUrl = process.env.BITAKIT_DATA_POSTGRES_URL;

/** A plugin package on its own (its models are its `src/server/models`) and the steps every database must pass. */
async function scenario({ env = '', columns, extra = async () => undefined }) {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-data-migrate-'));
  const put = async (name, value) => {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), value);
  };
  const model = (fields) => `model Note {\n  id String @id\n${fields}}\n`;
  const migrations = async () =>
    (await readdir(join(root, 'db/migrations'), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  const run = (options = {}) => migrate({ root, log: () => undefined, ...options });
  try {
    await put(
      'package.json',
      JSON.stringify({
        name: 'notes-plugin',
        type: 'module',
        bitakit: { id: 'notes', plugin: './plugin' },
      }),
    );
    if (env) await put('.env', env);
    await put('src/server/models/note.zmodel', model('  title String\n'));
    assert.equal(await run(), 0);
    assert.deepEqual(await columns(root), ['id', 'title']);
    assert.equal((await migrations()).length, 1);
    // Nothing changed: no new migration is left behind.
    assert.equal(await run(), 0);
    assert.equal((await migrations()).length, 1);
    // A new column: the table grows.
    await put('src/server/models/note.zmodel', model('  title String\n  body  String?\n'));
    assert.equal(await run({ name: 'body' }), 0);
    assert.deepEqual(await columns(root), ['id', 'title', 'body']);
    assert.equal((await migrations()).length, 2);
    // Production's two commands: nothing is left to apply, and the state can be asked.
    assert.equal(await run({ command: 'deploy' }), 0);
    assert.equal(await run({ command: 'status' }), 0);
    // A removed column is refused before anything is written.
    await put('src/server/models/note.zmodel', model('  body  String?\n'));
    await assert.rejects(run(), (error) => {
      assert.ok(isStop(error));
      assert.match(
        error.message,
        /Column "Note\.title" \(notes\) would be removed, with its values\./,
      );
      assert.match(error.message, /--allow-removal/);
      return true;
    });
    assert.deepEqual(await columns(root), ['id', 'title', 'body']);
    assert.equal((await migrations()).length, 2);
    const lock = JSON.parse(await readFile(join(root, 'db/tables.lock.json'), 'utf8'));
    assert.deepEqual(Object.keys(lock.tables.Note.columns), ['id', 'title', 'body']);
    await extra({ root, put, model, run, migrations });
    // On purpose it goes through.
    await put('src/server/models/note.zmodel', model('  body  String?\n'));
    assert.equal(await run({ allowRemoval: true, name: 'drop-title' }), 0);
    assert.deepEqual(await columns(root), ['id', 'body']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('migrate creates the tables, lets them grow and refuses to lose data', async () => {
  const SQLite = require('better-sqlite3');
  await scenario({
    columns: (root) => {
      const db = new SQLite(join(root, '.data', 'app.db'), { readonly: true });
      try {
        return db
          .prepare('pragma table_info(Note)')
          .all()
          .map((column) => column.name);
      } finally {
        db.close();
      }
    },
  });
});

test(
  'the same on PostgreSQL, where the written SQL is read for removals too',
  { skip: postgresUrl ? false : 'set BITAKIT_DATA_POSTGRES_URL to run it' },
  async () => {
    const { Client } = require('pg');
    const name = `bitakit_data_${randomBytes(6).toString('hex')}`;
    const admin = new Client({ connectionString: postgresUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const url = new URL(postgresUrl);
    url.pathname = `/${name}`;
    const query = async (text) => {
      const client = new Client({ connectionString: url.href });
      await client.connect();
      try {
        return (await client.query(text)).rows;
      } finally {
        await client.end();
      }
    };
    try {
      await scenario({
        // The address alone names the database kind.
        env: `DATABASE_URL=${url.href}\n`,
        columns: async () =>
          (
            await query(
              `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'Note' order by ordinal_position`,
            )
          ).map((row) => row.column_name),
        extra: async ({ root, put, model, run, migrations }) => {
          const lockFile = join(root, 'db/tables.lock.json');
          const lock = await readFile(lockFile, 'utf8');
          assert.equal(JSON.parse(lock).provider, 'postgresql');
          // Without the record of the tables the comparison sees nothing lost; the SQL still says so.
          await rm(lockFile);
          await assert.rejects(run(), (error) => {
            assert.ok(isStop(error));
            assert.match(error.message, /DROP COLUMN "title"/);
            return true;
          });
          assert.equal((await migrations()).length, 2);
          await writeFile(lockFile, lock);
          // The typed client of this package reads and writes the table.
          await put('src/server/models/note.zmodel', model('  title String\n  body  String?\n'));
          assert.equal(await run(), 0);
          await symlink(
            resolve(dirname(fileURLToPath(import.meta.url)), '../../../node_modules'),
            join(root, 'node_modules'),
          );
          const { schema } = await import(
            pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
          );
          const { ZenStackClient } = await import('@zenstackhq/orm');
          const { postgres } = await import('../dist/postgres.js');
          const client = new ZenStackClient(schema, {
            dialect: postgres({ connectionString: url.href }),
          });
          try {
            await client.note.create({ data: { id: 'n1', title: 'Kept in PostgreSQL' } });
            assert.deepEqual(await client.note.findMany(), [
              { id: 'n1', title: 'Kept in PostgreSQL', body: null },
            ]);
            // A column that still holds values goes only after a person confirms it in a terminal:
            // here, without one, nothing is written and the reason is said.
            await put('src/server/models/note.zmodel', model('  body  String?\n'));
            const said = [];
            assert.notEqual(await run({ allowRemoval: true, log: (line) => said.push(line) }), 0);
            assert.match(
              said.join('\n'),
              /No migration was written\..*run this command in a terminal/,
            );
            assert.equal((await migrations()).length, 2);
            assert.deepEqual(
              (await client.note.findMany()).map((note) => note.title),
              ['Kept in PostgreSQL'],
            );
            await client.note.deleteMany();
          } finally {
            await client.$disconnect();
          }
        },
      });
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    }
  },
);
