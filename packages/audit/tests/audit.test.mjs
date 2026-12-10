import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { defineAuditEvent, discoverAuditEvents } from '../dist/index.js';
import log, { actorOf } from '../dist/server/services/log.js';

const here = dirname(fileURLToPath(import.meta.url));

/** A request as an operation gets it (`ctx`): who is signed in and their active organization. */
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user:
      typeof user === 'string' ? { id: user, name: user[0].toUpperCase() + user.slice(1) } : user,
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });

test('the built package ships its table, its permission and its file kind', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/audit.zmodel'), 'utf8');
  assert.match(model, /model AuditEvent \{[^}]*@@owner\(ownerId\)/);
  const permissions = JSON.parse(
    await readFile(resolve(here, '../dist/plugin.permissions.json'), 'utf8'),
  );
  assert.match(JSON.stringify(permissions), /"audit":\["read"\]/);
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime, kind.from]),
    [['audit-events', 'server', '@bitakit/audit']],
  );
  const found = discoverAuditEvents(
    [
      {
        path: 'shared',
        value: defineAuditEvent({ label: 'Note shared', on: { operation: 'notes.share' } }),
      },
    ],
    'notes',
  );
  assert.deepEqual(
    found.map((event) => event.id),
    ['notes.shared'],
  );
  assert.deepEqual(actorOf({ user: { id: 'key:k1', name: 'Deploy key', key: true } }), {
    id: 'key:k1',
    kind: 'key',
    name: 'Deploy key',
  });
  assert.deepEqual(actorOf({ user: null }), { id: '', kind: 'system' });
});

test('the log keeps each organization’s events apart and answers them filtered', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-audit-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'audit-test',
        type: 'module',
        bitakit: { id: 'audit', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/audit.zmodel'),
      join(root, 'src/server/models/audit.zmodel'),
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
        definePlugin({ id: 'audit', services: { log } }),
      ],
    });
    dispose = runtime.mount();
    const audit = runtime.services.audit.log;
    const data = runtime.services.host.database;
    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');

    // By code, in the request's organization; who did it comes from the request.
    await audit.record(alice, {
      action: 'members.invited',
      subject: { type: 'invitation', name: 'New colleague' },
      data: { role: 'member' },
    });
    await audit.record(request({ id: 'key:k1', name: 'Deploy key', key: true }, 'studio'), {
      action: 'notes.imported',
      via: 'Importer',
      data: { count: 3 },
    });
    await audit.record(carol, { action: 'members.invited' });
    await assert.rejects(
      audit.record(request('dave'), { action: 'x' }),
      /belongs to an organization/,
    );
    // In the transaction of the change: both are kept, or neither.
    await assert.rejects(
      data.as(alice).$transaction(async (tx) => {
        await audit.record(alice, { action: 'notes.removed' }, tx);
        throw new Error('the change failed');
      }),
      /the change failed/,
    );
    // Work no request did names its owner and actor.
    await audit.recordAs(
      { ownerId: 'studio' },
      { action: 'billing.renewed', data: { secret: 'x'.repeat(10_000) } },
    );

    let page = await audit.list(alice);
    assert.deepEqual(page.items.map((item) => item.action).sort(), [
      'billing.renewed',
      'members.invited',
      'notes.imported',
    ]);
    assert.equal(page.total, 3);
    const byAction = Object.fromEntries(page.items.map((item) => [item.action, item]));
    assert.deepEqual(byAction['members.invited'].actor, {
      id: 'alice',
      kind: 'person',
      name: 'Alice',
    });
    assert.deepEqual(byAction['members.invited'].subject, {
      type: 'invitation',
      name: 'New colleague',
    });
    assert.deepEqual(byAction['notes.imported'].actor, {
      id: 'key:k1',
      kind: 'key',
      name: 'Deploy key',
    });
    assert.equal(byAction['notes.imported'].via, 'Importer');
    assert.deepEqual(byAction['billing.renewed'].actor, { id: 'system', kind: 'system' });
    assert.deepEqual(
      byAction['billing.renewed'].data,
      { truncated: true },
      'too much data is not kept',
    );
    assert.equal((await audit.list(carol)).total, 1);
    assert.equal((await audit.list(request('dave'))).total, 0);

    // Filters and paging.
    assert.equal((await audit.list(alice, { filter: { action: 'members.invited' } })).total, 1);
    assert.equal(
      (await audit.list(alice, { filter: { action: ['members.invited', 'notes.imported'] } }))
        .total,
      2,
    );
    assert.equal((await audit.list(alice, { filter: { actorId: 'key:k1' } })).total, 1);
    assert.equal(
      (await audit.list(alice, { filter: { subjectType: 'invitation', days: 7 } })).total,
      1,
    );
    page = await audit.list(alice, { pageSize: 2, page: 2, sort: 'oldest' });
    assert.deepEqual([page.items.length, page.total, page.page, page.pageSize], [1, 3, 2, 2]);

    // An event file: recorded after its operation succeeded, for the request's organization.
    const release = audit.register(
      'notes.shared',
      defineAuditEvent({
        label: 'Note shared',
        on: { operation: 'notes.share' },
        build: ({ input }) =>
          input.title ? { subject: { type: 'note', name: input.title } } : null,
      }),
    );
    assert.deepEqual(audit.actions(), [{ action: 'notes.shared', label: 'Note shared' }]);
    assert.equal(audit.waitsFor('notes.share'), true);
    assert.equal(audit.waitsFor('notes.read'), false);
    await audit.observed({
      operation: 'notes.share',
      input: { title: 'Plan' },
      result: {},
      ctx: alice,
    });
    await audit.observed({ operation: 'notes.share', input: {}, result: {}, ctx: alice });
    await audit.observed({
      operation: 'notes.share',
      input: { title: 'No organization' },
      result: {},
      ctx: request('dave'),
    });
    page = await audit.list(alice, { filter: { action: 'notes.shared' } });
    assert.deepEqual(
      page.items.map((item) => item.subject),
      [{ type: 'note', name: 'Plan' }],
    );
    release();
    assert.deepEqual(audit.actions(), []);

    // Old events go; when an organization goes, its log goes with it.
    assert.equal(await audit.cleanup(), 0);
    assert.deepEqual(await data.removeOwner('agency'), { AuditEvent: 1 });
    assert.equal(await audit.cleanup(-1), 4);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
