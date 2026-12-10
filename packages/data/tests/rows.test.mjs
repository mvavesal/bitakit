import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { migrate } from '../migrate.mjs';
import { defineDatabase, rowTables } from '../dist/server/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// A PostgreSQL server for the second test (see migrate.test.mjs).
const postgresUrl = process.env.BITAKIT_DATA_POSTGRES_URL;

const models = `model Note {
  id      String  @id @default(uuid())
  ownerId String
  title   String
  drafts  Draft[]

  @@owner(ownerId)
}
// A person's own draft of a note; it points at the note, so it must go before the note goes.
model Draft {
  id      String @id @default(uuid())
  note    Note   @relation(fields: [noteId], references: [id])
  noteId  String
  ownerId String
  userId  String
  text    String

  @@owner(ownerId)
  @@person(userId)
}
model Bookmark {
  id     String @id @default(uuid())
  userId String
  noteId String

  @@person(userId)
}
model Topic {
  id   String @id
  name String
}
// What only the server itself may hold: no request reaches it.
model Token {
  id    String @id
  value String

  @@server
}
`;

/** A request as an operation gets it (`ctx`): who is signed in and their active organization. */
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    ...(user ? { user: { id: user } } : {}),
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });
const titles = async (rows) => (await rows).map((row) => row.title ?? row.text).sort();

/** A plugin package with five tables in a fresh database, then the app's database service on it. */
async function scenario({ env = '', dialect }) {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-data-rows-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'rows-test',
        type: 'module',
        bitakit: { id: 'notes', plugin: './plugin' },
      }),
    );
    if (env) await writeFile(join(root, '.env'), env);
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await writeFile(join(root, 'src/server/models/note.zmodel'), models);
    await migrate({ root, log: () => undefined });
    // Rules live in the client, not in the database: the tables have no default for the two ids.
    const [migration] = await readdir(join(root, 'db/migrations'));
    const sql = await readFile(join(root, 'db/migrations', migration, 'migration.sql'), 'utf8');
    assert.match(sql, /"ownerId" TEXT NOT NULL,/);
    assert.doesNotMatch(sql, /auth|DEFAULT '/i);

    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    // A model that points at another goes first, so removing an owner never trips over a link.
    assert.deepEqual(rowTables(schema), [
      { model: 'Draft', owner: 'ownerId', person: 'userId' },
      { model: 'Note', owner: 'ownerId' },
      { model: 'Bookmark', person: 'userId' },
    ]);
    const started = [];
    const serve = async (options) => {
      const runtime = createRuntime({
        plugins: [
          definePlugin({
            id: 'host',
            services: { database: defineDatabase(schema, await dialect(root), options) },
          }),
        ],
      });
      started.push(runtime.mount());
      return runtime.services.host.database;
    };
    dispose = () => started.forEach((stop) => stop());
    const data = await serve();
    const alice = data.as(request('alice', 'studio'));
    const bob = data.as(request('bob', 'studio'));
    const carol = data.as(request('carol', 'agency'));

    // A new row gets the owner and the person of its request by itself.
    const plan = await alice.note.create({ data: { title: 'Plan' } });
    assert.equal(plan.ownerId, 'studio');
    const pitch = await carol.note.create({ data: { title: 'Pitch' } });
    assert.equal(pitch.ownerId, 'agency');
    const draft = await alice.draft.create({ data: { noteId: plan.id, text: 'Alice writes' } });
    assert.deepEqual([draft.ownerId, draft.userId], ['studio', 'alice']);
    await bob.draft.create({ data: { noteId: plan.id, text: 'Bob writes' } });
    await alice.bookmark.create({ data: { noteId: plan.id } });
    await carol.bookmark.create({ data: { noteId: pitch.id } });
    await alice.topic.create({ data: { id: 'news', name: 'News' } });

    // A request reads the rows of its owner; of a person's table only its own person's.
    assert.deepEqual(await titles(alice.note.findMany()), ['Plan']);
    assert.deepEqual(await titles(bob.note.findMany()), ['Plan']);
    assert.deepEqual(await titles(carol.note.findMany()), ['Pitch']);
    assert.deepEqual(await titles(alice.draft.findMany()), ['Alice writes']);
    assert.deepEqual(await titles(bob.draft.findMany()), ['Bob writes']);
    assert.equal(await carol.draft.count(), 0);
    assert.equal(await bob.bookmark.count(), 0);
    assert.equal(await carol.bookmark.count(), 1);
    // The same person in another organization is another owner.
    assert.equal(await data.as(request('alice', 'agency')).draft.count(), 0);
    // A table without a line is shared by the whole app, also for a request without a person.
    assert.equal((await carol.topic.findMany()).length, 1);
    assert.equal((await data.as(request()).topic.findMany()).length, 1);
    // Without a person or an organization a request has no rows in the other tables.
    assert.equal(await data.as(request()).note.count(), 0);
    assert.equal(await data.as(request('alice')).note.count(), 0);
    assert.equal(await data.as(request('alice')).bookmark.count(), 1);
    await assert.rejects(data.as(request('alice')).note.create({ data: { title: 'Nobody’s' } }));

    // Somebody else's row is not found, not changed and not removed.
    assert.equal(await carol.note.findUnique({ where: { id: plan.id } }), null);
    await assert.rejects(
      carol.note.update({ where: { id: plan.id }, data: { title: 'Taken' } }),
      (error) => error.reason === 'not-found',
    );
    assert.equal((await carol.note.updateMany({ data: { title: 'Taken' } })).count, 1);
    assert.equal((await carol.note.deleteMany({ where: { id: plan.id } })).count, 0);
    assert.equal((await bob.draft.deleteMany({ where: { id: draft.id } })).count, 0);
    // No row is made for another owner or person, and none moves to one.
    const refused = (error) => error.reason === 'rejected-by-policy';
    await assert.rejects(
      carol.note.create({ data: { title: 'Planted', ownerId: 'studio' } }),
      refused,
    );
    await assert.rejects(
      bob.draft.create({ data: { noteId: plan.id, text: 'As Alice', userId: 'alice' } }),
      refused,
    );
    await assert.rejects(
      alice.note.update({ where: { id: plan.id }, data: { ownerId: 'agency' } }),
      refused,
    );
    await assert.rejects(alice.note.updateMany({ data: { ownerId: 'agency' } }), refused);
    // The typed query builder follows the same rules; raw SQL is refused on a request's database.
    assert.deepEqual(await titles(carol.$qb.selectFrom('Note').selectAll().execute()), ['Taken']);
    await assert.rejects(carol.$queryRawUnsafe('select * from "Note"'), refused);
    // A transaction of a request stays that request.
    assert.deepEqual(
      await alice.$transaction(async (tx) => {
        await tx.note.create({ data: { title: 'Second' } });
        return titles(tx.note.findMany());
      }),
      ['Plan', 'Second'],
    );

    // A table with the @@server line is closed to every request, signed in or not; trusted
    // server code reads and writes it.
    await data.trusted.token.create({ data: { id: 't1', value: 'kept' } });
    assert.equal(await alice.token.count(), 0);
    assert.equal(await alice.token.findUnique({ where: { id: 't1' } }), null);
    assert.equal(await data.as(request()).token.count(), 0);
    await assert.rejects(alice.token.create({ data: { id: 't2', value: 'planted' } }), refused);
    assert.equal((await alice.token.updateMany({ data: { value: 'changed' } })).count, 0);
    assert.equal((await alice.token.deleteMany({})).count, 0);
    assert.deepEqual(await alice.$qb.selectFrom('Token').selectAll().execute(), []);
    assert.equal((await data.trusted.token.findUnique({ where: { id: 't1' } })).value, 'kept');

    // Trusted server code holds every row, and names the owner itself.
    assert.deepEqual(await titles(data.trusted.note.findMany()), ['Plan', 'Second', 'Taken']);
    await assert.rejects(data.trusted.note.create({ data: { title: 'Ownerless' } }));
    await data.trusted.note.create({ data: { title: 'Imported', ownerId: 'agency' } });
    assert.deepEqual(await titles(carol.note.findMany()), ['Imported', 'Taken']);
    // The owner of a request is the app's answer.
    // An app with another grouping than organizations says who the owner of a request is.
    const teams = await serve({
      owner: (ctx) => (ctx.user ? `team-of-${ctx.user.id}` : undefined),
    });
    await teams.as(request('dave', 'studio')).note.create({ data: { title: 'Team note' } });
    assert.deepEqual(await titles(teams.as(request('dave', 'agency')).note.findMany()), [
      'Team note',
    ]);
    assert.deepEqual(await titles(alice.note.findMany()), ['Plan', 'Second']);

    // Everything of one person, then everything of one owner; other people's and owners' rows stay.
    assert.deepEqual(await data.removePerson('alice'), { Draft: 1, Bookmark: 1 });
    assert.deepEqual(await titles(data.trusted.draft.findMany()), ['Bob writes']);
    assert.deepEqual(await data.removeOwner('studio'), { Draft: 1, Note: 2 });
    assert.deepEqual(await titles(data.trusted.note.findMany()), [
      'Imported',
      'Taken',
      'Team note',
    ]);
    assert.equal(await data.trusted.bookmark.count(), 1);
    assert.equal(await data.trusted.topic.count(), 1);
    assert.deepEqual(await data.removeOwner('studio'), { Draft: 0, Note: 0 });
    await assert.rejects(data.removeOwner(''), /needs their id/);
    await assert.rejects(data.removePerson(undefined), /needs their id/);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
}

test('a request sees and changes only the rows of its owner and its person (SQLite)', async () => {
  const { sqlite } = await import('../dist/sqlite.js');
  await scenario({ dialect: (root) => sqlite({ file: join(root, '.data/app.db') }) });
});

test(
  'the same on PostgreSQL',
  { skip: postgresUrl ? false : 'set BITAKIT_DATA_POSTGRES_URL to run it' },
  async () => {
    const { Client } = require('pg');
    const { postgres } = await import('../dist/postgres.js');
    const name = `bitakit_rows_${randomBytes(6).toString('hex')}`;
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
