import assert from 'node:assert/strict';
import test from 'node:test';
import { OperationError } from '@bitakit/core/server';
import {
  adminClient,
  AdminCallError,
  adminHeaders,
  signAdminCall,
  verifyAdminCall,
} from '../dist/index.js';
import { adminHandler, assertAdminCall, isAdminCall } from '../dist/server.js';

const secret = 's'.repeat(40);
const headersOf = (proof) =>
  new Headers({
    [adminHeaders.timestamp]: proof.timestamp,
    [adminHeaders.signature]: proof.signature,
  });

test('a call is proven by its signature: the name and the body are part of it, and it ages', () => {
  const now = 1_800_000_000_000;
  const proof = signAdminCall(secret, 'notes.overview', '{"days":7}', now);
  const call = { headers: headersOf(proof), body: '{"days":7}' };
  assert.equal(verifyAdminCall(secret, 'notes.overview', call, now), true);
  assert.equal(
    verifyAdminCall(secret, 'notes.remove-all', call, now),
    false,
    'a read never replays as a write',
  );
  assert.equal(
    verifyAdminCall(secret, 'notes.overview', { ...call, body: '{"days":8}' }, now),
    false,
  );
  assert.equal(verifyAdminCall('t'.repeat(40), 'notes.overview', call, now), false);
  assert.equal(verifyAdminCall(secret, 'notes.overview', call, now + 301_000), false);
  assert.equal(verifyAdminCall('short', 'notes.overview', call, now), false);
  assert.equal(verifyAdminCall(undefined, 'notes.overview', call, now), false);
  assert.equal(isAdminCall({ user: { id: 'system:admin', system: true } }), true);
  assert.equal(
    isAdminCall({ user: { id: 'system:admin' } }),
    false,
    'a person cannot name themself so',
  );
  assert.throws(() => assertAdminCall({ user: { id: 'u1', name: 'Ada' } }), /not found/i);
});

test('the route runs private admin operations for a proven call and refuses everything else alike', async () => {
  const calls = [];
  const server = {
    operations: async () => [
      { id: 'notes.admin.overview', exposed: false },
      { id: 'notes.admin.remove-all', exposed: false },
      { id: 'notes.admin.leaky', exposed: true },
      { id: 'notes.list', exposed: true },
    ],
    system(name) {
      assert.equal(name, 'admin');
      return {
        notes: {
          admin: {
            overview: async (input) => (calls.push(['overview', input]), { notes: 3 }),
            removeAll: async () => {
              throw new OperationError('CONFLICT', 'Nothing to remove.', { reason: 'EMPTY' });
            },
            leaky: async () => 'never',
          },
          list: async () => 'never',
        },
      };
    },
  };
  const route = adminHandler(server, { secret });
  const send = (name, body, proof = signAdminCall(secret, name, body)) =>
    route.POST(
      new Request(`https://app.test/api/admin/${name}`, {
        method: 'POST',
        headers: headersOf(proof),
        body,
      }),
    );

  let answer = await send('notes.overview', '{"days":7}');
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { data: { notes: 3 } });
  // An operation without input gets none, also when the client sends its empty object.
  await send('notes.overview', '{}');
  assert.deepEqual(calls, [
    ['overview', { days: 7 }],
    ['overview', undefined],
  ]);
  calls.pop();

  // All alike: a wrong secret, an unsigned call, a signature for another call, an operation that
  // is not an admin one, one that is exposed, a name that is no name.
  const wrong = signAdminCall('w'.repeat(40), 'notes.overview', '{}');
  for (const response of [
    await send('notes.overview', '{}', wrong),
    await route.POST(
      new Request('https://app.test/api/admin/notes.overview', { method: 'POST', body: '{}' }),
    ),
    await send('notes.remove-all', '{}', signAdminCall(secret, 'notes.overview', '{}')),
    await send('notes.list', '{}'),
    await send('notes.leaky', '{}'),
    await send('notes.unknown', '{}'),
    await send('..', '{}'),
  ]) {
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: { code: 'NOT_FOUND', message: 'Not found.' },
    });
  }
  assert.equal(calls.length, 1);
  answer = await send('notes.remove-all', '{}');
  assert.equal(answer.status, 409);
  assert.equal((await answer.json()).error.reason, 'EMPTY');
  assert.equal((await send('notes.overview', '{not json')).status, 400);

  // The admin app's client signs and reads the answer.
  const admin = adminClient({
    url: 'https://app.test/api/admin/',
    secret,
    fetch: (url, init) => route.POST(new Request(url, init)),
  });
  assert.deepEqual(await admin.call('notes.overview', { days: 30 }), { notes: 3 });
  await assert.rejects(
    admin.call('notes.remove-all'),
    (error) => error instanceof AdminCallError && error.status === 409 && error.code === 'CONFLICT',
  );
  await assert.rejects(admin.call('notes.unknown'), (error) => error.status === 404);
  await assert.rejects(
    adminClient({ url: 'https://app.test/api/admin', secret: 'short' }).call('notes.overview'),
    /missing or too short/,
  );
});
