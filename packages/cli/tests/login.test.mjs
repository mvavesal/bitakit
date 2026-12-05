import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { login, logout, marketplaceStatus, openDesk, publish, whoami } from '../src/index.mjs';
import { bitakitWith, project } from './helpers.mjs';

const integrity = 'sha512-' + 'a'.repeat(86) + '==';

/**
 * A marketplace with the terminal sign-in, the publishing operations a key calls, and an npm
 * registry. `state.polls` are the answers of the next key requests in order (`'pending'`,
 * `'slow'`, `'denied'`, `'expired'`, or a publisher slug to sign in for); `keys` are the keys the
 * marketplace knows, by secret.
 */
async function stub(t, state = {}) {
  const calls = [];
  const keys = new Map(Object.entries(state.keys ?? {}));
  const polls = [...(state.polls ?? [])];
  const publishers = {
    acme: { id: 'org-acme', name: 'Acme', slug: 'acme' },
    globex: { id: 'org-globex', name: 'Globex', slug: 'globex' },
  };
  let issued = 0;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://stub');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    const input = text ? JSON.parse(text) : undefined;
    const send = (status, value) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(value));
    };
    calls.push({ path: url.pathname, input, authorization: request.headers.authorization });
    if (request.method === 'GET' && url.pathname.startsWith('/registry/'))
      return send(200, { dist: { integrity } });
    if (request.method === 'PUT') return send(200, {});
    if (url.pathname === '/api/auth/device/code') {
      if (state.noSignIn) return send(404, {});
      if (input.client_id !== 'bitakit-cli')
        return send(400, { error: 'invalid_client', error_description: 'Invalid client ID' });
      return send(200, {
        device_code: 'device-code-1',
        user_code: 'ABCDEFGH',
        verification_uri: `${origin}/device`,
        verification_uri_complete: `${state.foreignAddress ?? origin}/device?user_code=ABCDEFGH`,
        expires_in: state.expiresIn ?? 600,
        interval: 5,
      });
    }
    if (url.pathname === '/api/auth/device/publisher-key') {
      const next = polls.shift() ?? 'pending';
      if (next === 'pending')
        return send(400, {
          error: 'authorization_pending',
          error_description: 'Authorization pending',
        });
      if (next === 'slow')
        return send(400, { error: 'slow_down', error_description: 'Polling too frequently' });
      if (next === 'denied')
        return send(400, { error: 'access_denied', error_description: 'Access denied' });
      if (next === 'expired')
        return send(400, { error: 'expired_token', error_description: 'Device code has expired' });
      const secret = `bmk_terminal_${(issued += 1)}`;
      keys.set(secret, next);
      return send(200, {
        access_token: secret,
        token_type: 'Bearer',
        expires_in: 90 * 86400,
        key: {
          id: `key-${issued}`,
          name: 'CLI · Ada · adas-macbook',
          expiresAt: '2027-03-05T12:00:00.000Z',
        },
        publisher: publishers[next],
      });
    }
    if (!url.pathname.startsWith('/api/rpc/')) return send(404, {});
    const operation = url.pathname.slice('/api/rpc/'.length);
    const secret = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    const slug = keys.get(secret);
    if (!slug) return send(401, { error: { code: 'UNAUTHORIZED', message: 'Sign in.' } });
    if (operation === 'api-keys.current.revoke') {
      keys.delete(secret);
      return send(200, { data: { revoked: true } });
    }
    if (operation === 'publish.overview')
      return send(200, {
        data: {
          publisher: { ...publishers[slug], trust: 'community' },
          canSubmit: true,
          items: [{ id: `${slug}/price-field`, title: 'Price field', version: '1.1.0' }],
          submissions: [
            {
              id: 'old',
              itemId: `${slug}/price-field`,
              version: '1.1.0',
              title: 'Price field',
              status: 'approved',
              note: '',
              updatedAt: '2026-11-01T10:00:00.000Z',
            },
            {
              id: 'new',
              itemId: `${slug}/price-field`,
              version: '1.2.0',
              title: 'Price field',
              status: 'rejected',
              note: 'The cover is blurry.',
              updatedAt: '2026-12-01T10:00:00.000Z',
            },
          ],
        },
      });
    if (operation === 'publish.uploads.start')
      return send(200, { data: { id: 'upload-1', files: [] } });
    if (operation === 'publish.uploads.finish') return send(200, { data: { id: 'draft-1' } });
    return send(404, { error: { code: 'NOT_FOUND', message: 'Operation not found.' } });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const config = await project({}, t);
  const env = {
    BITAKIT_MARKETPLACE_URL: origin,
    BITAKIT_CONFIG_DIR: config,
    npm_config_registry: `${origin}/registry`,
  };
  return { origin, env, config, calls, keys, state };
}

/** Signs in with every wait skipped; `waits` records how long each one would have been. */
async function signIn(market, extra = {}) {
  const waits = [];
  const lines = [];
  const opened = [];
  const result = await login({
    env: market.env,
    computer: 'adas-macbook',
    wait: async (ms) => void waits.push(ms),
    log: (line) => lines.push(line),
    open: async (address) => void opened.push(address),
    ...extra,
  });
  return { result, waits, lines, opened };
}

const keysFile = (market) => path.join(market.config, 'marketplace.json');
const stored = async (market) => JSON.parse(await readFile(keysFile(market), 'utf8'));

test('login shows the code, waits as told and stores the key only the user can read', async (t) => {
  const market = await stub(t, { polls: ['pending', 'slow', 'pending', 'acme'] });
  const { result, waits, lines, opened } = await signIn(market);

  assert.equal(result.ok, true);
  assert.deepEqual(result.publisher, { id: 'org-acme', name: 'Acme', slug: 'acme' });
  assert.deepEqual(result.key, {
    name: 'CLI · Ada · adas-macbook',
    expiresAt: '2027-03-05T12:00:00.000Z',
  });
  assert.equal(result.file, keysFile(market));
  // Never the key itself in what a command answers or prints.
  assert.doesNotMatch(JSON.stringify(result) + lines.join('\n'), /bmk_/);

  assert.equal(lines[0], 'Code: ABCD-EFGH');
  assert.deepEqual(opened, [`${market.origin}/device?user_code=ABCDEFGH`]);
  // Five seconds between questions, five more after the marketplace said to slow down.
  assert.deepEqual(waits, [5000, 5000, 10000, 10000]);
  const [start, ...polls] = market.calls;
  assert.deepEqual(start.input, { client_id: 'bitakit-cli', device_name: 'adas-macbook' });
  assert.equal(polls.length, 4);
  assert.deepEqual(polls[0].input, {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code: 'device-code-1',
    client_id: 'bitakit-cli',
  });
  assert.ok(market.calls.every((call) => call.authorization === undefined));

  const file = await stored(market);
  assert.equal(file.marketplaces[market.origin].current, 'org-acme');
  assert.equal(file.marketplaces[market.origin].keys['org-acme'].token, 'bmk_terminal_1');
  if (process.platform !== 'win32')
    assert.equal((await stat(keysFile(market))).mode & 0o777, 0o600);
});

test('a second sign-in adds a publisher; commands use the key that matches the item', async (t) => {
  const market = await stub(t, { polls: ['acme', 'globex'] });
  await signIn(market);
  await signIn(market);
  const file = await stored(market);
  assert.deepEqual(Object.keys(file.marketplaces[market.origin].keys), ['org-acme', 'org-globex']);
  assert.equal(file.marketplaces[market.origin].current, 'org-globex');

  const who = await whoami({ env: market.env });
  assert.deepEqual(
    who.publishers.map(({ slug, current, state, key }) => [slug, current, state, key.name]),
    [
      ['acme', false, 'valid', 'CLI · Ada · adas-macbook'],
      ['globex', true, 'valid', 'CLI · Ada · adas-macbook'],
    ],
  );
  assert.equal(who.environment, undefined);
  assert.doesNotMatch(JSON.stringify(who), /bmk_/);

  // A package whose item belongs to Acme publishes with Acme's key, not the last one.
  const root = await project(
    {
      'package.json': {
        name: '@acme/price-field',
        version: '1.2.0',
        description: 'A price field.',
        bitakit: { plugin: './plugin', id: 'price-field' },
      },
      'marketplace/listing.json': { id: 'acme/price-field' },
    },
    t,
  );
  market.calls.length = 0;
  const done = await publish({ cwd: root, env: market.env });
  assert.equal(done.ok, true, JSON.stringify(done.issues));
  assert.equal(done.status, 'draft');
  const used = new Set(market.calls.map((call) => call.authorization).filter(Boolean));
  assert.deepEqual([...used], ['Bearer bmk_terminal_1']);

  // Without an id yet, the publisher signed in last.
  const status = await marketplaceStatus({ env: market.env });
  assert.equal(status.publisher.slug, 'globex');
  assert.equal(
    (await marketplaceStatus({ env: market.env, publisher: 'acme' })).publisher.slug,
    'acme',
  );
});

test('BITAKIT_MARKETPLACE_TOKEN wins over a stored key', async (t) => {
  const market = await stub(t, { polls: ['acme'], keys: { bmk_ci: 'globex' } });
  const env = { ...market.env, BITAKIT_MARKETPLACE_TOKEN: 'bmk_ci' };
  const { result } = await signIn(market, { env });
  assert.equal(result.shadowed, true);
  const status = await marketplaceStatus({ env });
  assert.equal(status.publisher.slug, 'globex');
  const who = await whoami({ env });
  assert.deepEqual(who.environment, {
    variable: 'BITAKIT_MARKETPLACE_TOKEN',
    state: 'valid',
    publisher: { name: 'Globex', slug: 'globex' },
  });
  assert.deepEqual(
    who.publishers.map(({ slug, state }) => [slug, state]),
    [['acme', 'valid']],
  );
});

test("status lists what was handed in, newest first, with the reviewer's note", async (t) => {
  const market = await stub(t, { polls: ['acme'] });
  await signIn(market);
  const status = await marketplaceStatus({ env: market.env });
  assert.deepEqual(status.versions, [
    {
      id: 'new',
      item: 'acme/price-field',
      version: '1.2.0',
      title: 'Price field',
      status: 'rejected',
      note: 'The cover is blurry.',
      updatedAt: '2026-12-01T10:00:00.000Z',
      address: `${market.origin}/publish/submissions/new`,
    },
    {
      id: 'old',
      item: 'acme/price-field',
      version: '1.1.0',
      title: 'Price field',
      status: 'approved',
      note: undefined,
      updatedAt: '2026-11-01T10:00:00.000Z',
      address: `${market.origin}/acme/price-field`,
    },
  ]);
  assert.deepEqual(status.items, [
    {
      id: 'acme/price-field',
      title: 'Price field',
      version: '1.1.0',
      address: `${market.origin}/acme/price-field`,
    },
  ]);

  const run = await bitakitWith(market.env, market.config, 'marketplace', 'status');
  assert.equal(run.code, 0, run.stderr);
  assert.match(run.stdout, /Acme \(acme\) on http:\/\/127\.0\.0\.1:\d+ · community/);
  assert.match(
    run.stdout,
    /rejected\s+acme\/price-field 1\.2\.0\s+2026-12-01\n\s+The cover is blurry\./,
  );
});

test('logout revokes each key on the marketplace and forgets it here', async (t) => {
  const market = await stub(t, { polls: ['acme', 'globex'] });
  await signIn(market);
  await signIn(market);

  const one = await logout({ env: market.env, publisher: 'acme' });
  assert.deepEqual(
    one.removed.map(({ publisher, revoked }) => [publisher.slug, revoked]),
    [['acme', true]],
  );
  assert.equal(market.keys.has('bmk_terminal_1'), false);
  assert.equal(market.keys.has('bmk_terminal_2'), true);
  assert.deepEqual(Object.keys((await stored(market)).marketplaces[market.origin].keys), [
    'org-globex',
  ]);

  // A key the marketplace no longer knows counts as revoked; an unreachable one is said so.
  market.keys.delete('bmk_terminal_2');
  const rest = await logout({ env: market.env });
  assert.deepEqual(
    rest.removed.map(({ publisher, revoked, note }) => [publisher.slug, revoked, note]),
    [['globex', true, undefined]],
  );
  assert.deepEqual((await stored(market)).marketplaces, {});
  assert.deepEqual((await logout({ env: market.env })).removed, []);

  const again = await stub(t, { polls: ['acme'] });
  await signIn(again);
  const offline = await logout({
    env: again.env,
    fetch: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(offline.removed[0].revoked, false);
  assert.match(offline.removed[0].note, /could not be reached.*may still work.*API keys/);
  assert.deepEqual((await stored(again)).marketplaces, {});
});

test('a denied, expired or unavailable sign-in stores nothing and says what to do', async (t) => {
  const denied = await stub(t, { polls: ['pending', 'denied'] });
  await assert.rejects(signIn(denied), /The sign-in was not confirmed: Access denied/);
  await assert.rejects(stat(keysFile(denied)), { code: 'ENOENT' });

  const expired = await stub(t, { polls: ['expired'] });
  await assert.rejects(signIn(expired), /The code expired before it was confirmed/);

  // The code's own lifetime also ends the wait, without asking the marketplace again.
  const slow = await stub(t, { expiresIn: 12 });
  let clock = 0;
  const waiting = signIn(slow, {
    now: () => clock,
    wait: async (ms) => void (clock += ms),
  });
  await assert.rejects(waiting, /The code expired before it was confirmed/);
  assert.equal(slow.calls.filter((call) => call.path.endsWith('/publisher-key')).length, 2);

  const none = await stub(t, { noSignIn: true });
  await assert.rejects(
    signIn(none),
    /does not offer signing in from a terminal.*Settings › Organization › API keys.*BITAKIT_MARKETPLACE_TOKEN/,
  );

  // Only the marketplace's own page is opened.
  const foreign = await stub(t, { foreignAddress: 'https://elsewhere.example' });
  const { opened } = await signIn(foreign).then(
    () => ({ opened: ['signed in'] }),
    (error) => {
      assert.match(error.message, /unexpected answer/);
      return { opened: [] };
    },
  );
  assert.deepEqual(opened, []);
});

test('a stored key that ended or was revoked says to sign in again', async (t) => {
  const market = await stub(t, { polls: ['acme'] });
  await signIn(market);
  const root = await project(
    {
      'package.json': {
        name: '@acme/price-field',
        version: '1.2.0',
        description: 'A price field.',
        bitakit: { plugin: './plugin', id: 'price-field' },
      },
      'marketplace/listing.json': { id: 'acme/price-field' },
    },
    t,
  );

  // Revoked on the marketplace.
  market.keys.clear();
  await assert.rejects(
    publish({ cwd: root, env: market.env }),
    /refused the publisher key.*The key on this computer may be revoked or expired: run bitakit login again/,
  );
  assert.equal((await whoami({ env: market.env })).publishers[0].state, 'refused');

  // Past its end date: said without asking the marketplace.
  market.calls.length = 0;
  const late = new Date('2027-03-06T00:00:00.000Z').getTime();
  assert.equal((await whoami({ env: market.env, now: () => late })).publishers[0].state, 'expired');
  assert.equal(market.calls.length, 0);

  // No key at all names both ways.
  const empty = await stub(t);
  const run = await bitakitWith(empty.env, root, 'publish', '--yes');
  assert.equal(run.code, 1);
  assert.match(
    run.stderr,
    /No publisher key for http.*run bitakit login.*BITAKIT_MARKETPLACE_TOKEN/,
  );
  const who = await bitakitWith(empty.env, root, 'whoami');
  assert.match(who.stdout, /Not signed in\. Run bitakit login\./);
});

test("marketplace open goes to the folder's item on the desk, or to the desk itself", async (t) => {
  const env = { BITAKIT_MARKETPLACE_URL: 'http://localhost:4010' };
  const published = await project(
    {
      'package.json': { name: 'acme-notes', version: '1.0.0', bitakit: { plugin: './plugin' } },
      'marketplace/listing.json': { id: 'acme/notes' },
    },
    t,
  );
  const opened = [];
  // Nothing is asked of the marketplace and no key is read: the browser has the sign-in.
  const result = await openDesk({ cwd: published, env, open: async (at) => opened.push(at) });
  assert.deepEqual(result, {
    version: 1,
    ok: true,
    marketplace: 'http://localhost:4010',
    item: 'acme/notes',
    address: 'http://localhost:4010/publish/items/acme/notes',
    opened: true,
  });
  assert.deepEqual(opened, ['http://localhost:4010/publish/items/acme/notes']);

  // A folder without an item id, a typed id that is none, and no project at all: the desk.
  const unpublished = await project({ 'package.json': { name: 'acme-notes' } }, t);
  for (const cwd of [
    unpublished,
    await project(
      { 'package.json': { name: 'x' }, 'marketplace/listing.json': { id: '../admin' } },
      t,
    ),
    await project({}, t),
  ]) {
    const desk = await openDesk({ cwd, env });
    assert.equal(desk.item, undefined);
    assert.equal(desk.address, 'http://localhost:4010/publish');
    assert.equal(desk.opened, false);
  }

  // A browser that does not start leaves the address to copy.
  const failed = await openDesk({
    cwd: published,
    env,
    open: async () => {
      throw new Error('no browser');
    },
  });
  assert.equal(failed.opened, false);
  assert.equal(failed.address, 'http://localhost:4010/publish/items/acme/notes');
});
