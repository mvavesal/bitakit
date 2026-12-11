import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { discoverJobs } from '@bitakit/jobs';
import jobsPlugin from '@bitakit/jobs/server';
import { defineSecrets } from '@bitakit/secrets/server';
import { z } from 'zod';
import { defineIntegration, discoverIntegrations } from '../dist/index.js';
import serverPlugin from '../dist/server.js';
import publish from '../dist/server/contributions/jobs/publish.js';
import connections, { fieldsOf } from '../dist/server/services/connections.js';
import { integrationsWebhook } from '../dist/webhook.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });

// A service like Stripe: a signed `acme-signature: <seconds>,<hmac of "seconds.body">`.
const acme = defineIntegration({
  label: 'Acme Pay',
  description: 'Payments.',
  settings: z.object({
    account: z.string().min(3).meta({ title: 'Account', placeholder: 'acct_…' }),
    apiKey: z.string().startsWith('sk_').meta({ title: 'Secret key', secret: true }),
    signingSecret: z.string().startsWith('whsec_').meta({ secret: true }),
    region: z.string().optional(),
  }),
  inbound: {
    events: { 'invoice.paid': 'Invoice paid' },
    verify({ headers, body }, { secrets, crypto, now }) {
      const [seconds, signature] = (headers.get('acme-signature') ?? '').split(',');
      const expected = crypto.hmacSha256Hex(secrets.signingSecret ?? '', `${seconds}.${body}`);
      if (!signature || !crypto.safeEqual(signature, expected)) return { ok: false };
      if (Math.abs(now / 1000 - Number(seconds)) > 300) return { ok: false };
      const event = JSON.parse(body);
      return { ok: true, id: event.id, type: event.type, data: event.data };
    },
  },
  actions: {
    'payment-link': {
      label: 'Create a payment link',
      input: z.object({ amount: z.number().int().positive() }),
      run: ({ secrets, settings, input }) => ({
        url: `https://pay.example/${settings.account}/${input.amount}`,
        key: secrets.apiKey.slice(0, 3),
      }),
    },
  },
});
const signed = (secret, body, seconds = Math.floor(Date.now() / 1000)) => ({
  'content-type': 'application/json',
  'acme-signature': `${seconds},${createHmac('sha256', secret).update(`${seconds}.${body}`).digest('hex')}`,
});

test('the built package ships its tables, its permission, its file kind and its job', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/integrations.zmodel'), 'utf8');
  assert.match(model, /model IntegrationConnection \{[^}]*@@owner\(ownerId\)/);
  assert.match(
    model,
    /model IntegrationEvent \{[^}]*@@unique\(\[ownerId, integration, externalId\]\)/,
  );
  const permissions = await readFile(resolve(here, '../dist/plugin.permissions.json'), 'utf8');
  assert.match(permissions.replace(/\s/g, ''), /"integrations":\["manage"\]/);
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime]),
    [['integrations', 'server']],
  );
  assert.deepEqual(
    serverPlugin().contributions.jobs.map((job) => job.id),
    ['integrations.publish'],
  );
  assert.deepEqual(
    discoverIntegrations([{ path: 'acme', value: acme, source: 'acme.ts' }], 'payments').map(
      (found) => [found.id, found.plugin],
    ),
    [['acme', 'payments']],
  );
  // The form follows the zod object: titles, a readable name without one, secrets, optional fields.
  assert.deepEqual(
    fieldsOf(acme.settings).map((field) => [field.key, field.label, field.secret, field.optional]),
    [
      ['account', 'Account', false, false],
      ['apiKey', 'Secret key', true, false],
      ['signingSecret', 'Signing secret', true, false],
      ['region', 'Region', false, true],
    ],
  );
});

/** An app with the tables, the jobs and the service; `database` options and the package's config as given. */
async function setup({ owner, path } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-integrations-'));
  await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'integrations-test',
      type: 'module',
      bitakit: { id: 'integrations', plugin: './plugin' },
    }),
  );
  await mkdir(join(root, 'src/server/models'), { recursive: true });
  await cp(
    resolve(here, '../src/server/models/integrations.zmodel'),
    join(root, 'src/server/models/integrations.zmodel'),
  );
  await cp(
    resolve(here, '../../jobs/src/server/models/job.zmodel'),
    join(root, 'src/server/models/job.zmodel'),
  );
  const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
  const { schema } = await import(pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href);
  const { sqlite } = await import('@bitakit/data/sqlite');
  const runtime = createRuntime({
    plugins: [
      definePlugin({
        id: 'host',
        services: {
          database: defineDatabase(
            schema,
            sqlite({ file: join(root, '.data/app.db') }),
            owner ? { owner } : undefined,
          ),
          secrets: defineSecrets({ key: 'k'.repeat(48) }),
        },
      }),
      jobsPlugin(),
      // The service alone: a test runtime takes no server operations.
      definePlugin({
        id: 'integrations',
        events: serverPlugin().events,
        services: { connections },
        contributions: {
          jobs: discoverJobs([{ value: publish, path: 'publish' }], 'integrations'),
        },
      }),
    ],
    configOverrides: { jobs: { timer: false }, ...(path ? { integrations: { path } } : {}) },
  });
  const dispose = runtime.mount();
  await runtime.ready;
  const hub = runtime.services.integrations.connections;
  const queue = runtime.services.jobs.queue;
  const data = runtime.services.host.database;
  const settle = async () => {
    for (let round = 0; round < 200; round++) {
      await queue.drain();
      const busy = await data.trusted.job.count({ where: { leaseOwner: { not: null } } });
      if (!busy) return;
      await new Promise((done) => setTimeout(done, 15));
    }
    throw new Error('The jobs did not settle.');
  };
  const heard = [];
  runtime.events.on('integrations.received', (event) => heard.push(event.data));
  return { root, dispose, hub, data, settle, heard };
}

test('an organization connects a service; its signed requests are counted once and published', async () => {
  const app = await setup();
  try {
    const { hub, data, settle, heard } = app;
    const release = hub.add('acme', acme, 'payments');
    assert.throws(() => hub.add('acme', acme, 'other'), /comes twice/);
    assert.throws(() => hub.add('Acme Pay', acme, 'other'), /no usable name/);
    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');

    // Nothing connected yet; what the app offers is there for workflows.
    const first = await hub.overview(alice);
    assert.equal(first.secretsAvailable, true);
    assert.deepEqual(
      first.items.map((item) => [item.id, item.connection]),
      [['acme', null]],
    );
    const offered = hub.registry();
    assert.deepEqual(
      offered.map(({ actions, ...rest }) => ({
        ...rest,
        actions: actions.map(({ fields, ...action }) => ({
          ...action,
          fields: fields.map((field) => [field.key, field.kind, field.optional]),
        })),
      })),
      [
        {
          id: 'acme',
          label: 'Acme Pay',
          description: 'Payments.',
          events: [{ type: 'invoice.paid', label: 'Invoice paid' }],
          actions: [
            {
              id: 'payment-link',
              label: 'Create a payment link',
              description: null,
              fields: [['amount', 'number', false]],
            },
          ],
        },
      ],
    );

    // Connecting: the fields are checked; secrets are sealed and never answered.
    await assert.rejects(
      hub.connect(request('dave'), { integration: 'acme', settings: {} }),
      /belong to an organization/,
    );
    await assert.rejects(
      hub.connect(alice, {
        integration: 'acme',
        settings: { account: 'acct_1', apiKey: 'pk_wrong', signingSecret: 'whsec_s' },
      }),
      (error) =>
        error.code === 'BAD_REQUEST' &&
        error.reason === 'INTEGRATION_SETTINGS' &&
        error.issues.some((issue) => issue.path[0] === 'apiKey'),
    );
    const made = await hub.connect(alice, {
      integration: 'acme',
      settings: { account: 'acct_1', apiKey: 'sk_live_1', signingSecret: 'whsec_s' },
    });
    assert.equal(made.connection.enabled, true);
    assert.deepEqual(made.connection.settings, { account: 'acct_1' });
    assert.deepEqual(made.connection.secrets, { apiKey: true, signingSecret: true });
    assert.match(made.connection.address, /^\/api\/integrations\/[A-Za-z0-9_-]{32}$/);
    assert.equal(JSON.stringify(made).includes('sk_live_1'), false);
    const stored = await data.trusted.integrationConnection.findFirst({ where: {} });
    assert.equal(stored.ownerId, 'studio');
    assert.match(stored.secrets, /^v1\./, 'the secrets are stored sealed');
    assert.equal(stored.secrets.includes('sk_live_1'), false);
    // Another organization sees its own connections only.
    assert.equal((await hub.overview(carol)).items[0].connection, null);
    // An empty secret keeps its value; a stale version is refused.
    const changed = await hub.connect(alice, {
      integration: 'acme',
      settings: { account: 'acct_2', apiKey: '', signingSecret: '' },
      expectedVersion: 1,
    });
    assert.equal(changed.connection.version, 2);
    assert.deepEqual(changed.connection.secrets, { apiKey: true, signingSecret: true });
    await assert.rejects(
      hub.connect(alice, { integration: 'acme', settings: {}, expectedVersion: 1 }),
      (error) => error.code === 'CONFLICT' && error.reason === 'INTEGRATION_CHANGED',
    );

    // Actions run with the organization's connection.
    assert.deepEqual(await hub.run('studio', 'acme', 'payment-link', { amount: 500 }), {
      url: 'https://pay.example/acct_2/500',
      key: 'sk_',
    });
    await assert.rejects(hub.run('studio', 'acme', 'payment-link', { amount: -1 }), /other values/);
    await assert.rejects(
      hub.run('agency', 'acme', 'payment-link', { amount: 5 }),
      (error) => error.reason === 'INTEGRATION_NOT_CONNECTED',
    );

    // The service's requests: checked, counted once, published by a job.
    const hook = changed.connection.address.split('/').pop();
    const body = JSON.stringify({
      id: 'evt_1',
      type: 'invoice.paid',
      data: { amount: 1200, customer: 'cus_1', card: { number: '4242' }, note: 'x'.repeat(900) },
    });
    await assert.rejects(
      hub.receive({ hook, body, headers: signed('whsec_wrong', body) }),
      (error) => error.code === 'UNAUTHORIZED',
    );
    await assert.rejects(
      hub.receive({ hook: 'x'.repeat(32), body, headers: signed('whsec_s', body) }),
      (error) => error.code === 'NOT_FOUND',
    );
    assert.deepEqual(await hub.receive({ hook, body, headers: signed('whsec_s', body) }), {
      handled: true,
    });
    assert.deepEqual(await hub.receive({ hook, body, headers: signed('whsec_s', body) }), {
      handled: false,
      reason: 'duplicate',
    });
    const other = JSON.stringify({ id: 'evt_2', type: 'customer.created', data: {} });
    assert.deepEqual(await hub.receive({ hook, body: other, headers: signed('whsec_s', other) }), {
      handled: false,
      reason: 'ignored',
    });
    await settle();
    assert.equal(heard.length, 1);
    const [event] = heard;
    assert.equal(event.organizationId, 'studio');
    assert.equal(event.integration, 'acme');
    assert.equal(event.type, 'invoice.paid');
    assert.equal(event.id, 'evt_1');
    // Plain facts only: the nested card is dropped, a long text cut.
    assert.deepEqual(Object.keys(event.data), ['amount', 'customer', 'note']);
    assert.equal(event.data.note.length, 500);
    assert.ok((await hub.overview(alice)).items[0].connection.lastEventAt);

    // The route: the key from the address, the answer's status from the refusal.
    const route = integrationsWebhook({
      system: () => ({ integrations: { receive: (input) => hub.receive(input) } }),
    });
    const post = (key, text, headers) =>
      route.POST(
        new Request(`http://app.test/api/integrations/${key}`, {
          method: 'POST',
          body: text,
          headers,
        }),
      );
    const again = JSON.stringify({ id: 'evt_3', type: 'invoice.paid', data: { amount: 5 } });
    const answered = await post(hook, again, signed('whsec_s', again));
    assert.equal(answered.status, 200);
    assert.deepEqual(await answered.json(), { received: true, handled: true });
    assert.equal((await post(hook, again, signed('whsec_wrong', again))).status, 401);
    assert.equal((await post(hook, 'x'.repeat(600 * 1024), {})).status, 413);

    // Paused: requests are answered and dropped, actions refuse.
    const current = (await hub.overview(alice)).items[0].connection;
    const paused = await hub.pause(alice, {
      integration: 'acme',
      expectedVersion: current.version,
    });
    assert.equal(paused.connection.enabled, false);
    const late = JSON.stringify({ id: 'evt_4', type: 'invoice.paid', data: {} });
    assert.deepEqual(await hub.receive({ hook, body: late, headers: signed('whsec_s', late) }), {
      handled: false,
      reason: 'paused',
    });
    await assert.rejects(
      hub.run('studio', 'acme', 'payment-link', { amount: 5 }),
      (error) => error.reason === 'INTEGRATION_PAUSED',
    );
    const resumed = await hub.resume(alice, {
      integration: 'acme',
      expectedVersion: paused.connection.version,
    });
    assert.equal(resumed.connection.enabled, true);

    // Disconnected: the address answers nothing; the events stay counted.
    await assert.rejects(
      hub.disconnect(carol, { integration: 'acme', expectedVersion: resumed.connection.version }),
      /not connected/,
    );
    await hub.disconnect(alice, {
      integration: 'acme',
      expectedVersion: resumed.connection.version,
    });
    assert.equal((await hub.overview(alice)).items[0].connection, null);
    await assert.rejects(
      hub.receive({ hook, body: late, headers: signed('whsec_s', late) }),
      (error) => error.code === 'NOT_FOUND',
    );
    await settle();
    assert.equal(heard.length, 2);
    assert.equal(await data.trusted.integrationEvent.count({ where: { ownerId: 'studio' } }), 2);
    release();
    assert.deepEqual(hub.registry(), []);
  } finally {
    app.dispose();
    await rm(app.root, { recursive: true, force: true });
  }
});

test('an app whose rows belong to another owner seals, addresses and publishes for that owner', async () => {
  // Like KnightCMS: the owner is the request's place (a workspace), not its organization.
  const app = await setup({ owner: (ctx) => ctx.member?.place, path: '/hooks/{owner}' });
  try {
    const { hub, data, settle, heard } = app;
    hub.add('acme', acme, 'payments');
    const inPlace = (place) => ({ ...request('alice', 'studio'), member: { place } });
    const made = await hub.connect(inPlace('place-1'), {
      integration: 'acme',
      settings: { account: 'acct_1', apiKey: 'sk_live_1', signingSecret: 'whsec_s' },
    });
    assert.match(made.connection.address, /^\/hooks\/place-1\/[A-Za-z0-9_-]{32}$/);
    assert.deepEqual(made.connection.secrets, { apiKey: true, signingSecret: true });
    const stored = await data.trusted.integrationConnection.findFirst({ where: {} });
    assert.equal(stored.ownerId, 'place-1');
    // The secrets open for the row's owner: the action gets the key, a change keeps it.
    assert.equal((await hub.run('place-1', 'acme', 'payment-link', { amount: 5 })).key, 'sk_');
    const changed = await hub.connect(inPlace('place-1'), {
      integration: 'acme',
      settings: { account: 'acct_2', apiKey: '', signingSecret: '' },
      expectedVersion: 1,
    });
    assert.deepEqual(changed.connection.secrets, { apiKey: true, signingSecret: true });
    assert.equal((await hub.overview(inPlace('place-2'))).items[0].connection, null);

    // A keeper is waited for: while it fails, the event is not published and its job stays.
    const kept = [];
    let failing = true;
    hub.onReceived(async (event) => {
      if (failing) throw new Error('not now');
      kept.push([event.ownerId, event.id]);
    });
    const hook = made.connection.address.split('/').pop();
    const body = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', data: { amount: 1 } });
    await assert.rejects(
      hub.receive({ owner: 'place-2', hook, body, headers: signed('whsec_s', body) }),
      (error) => error.code === 'NOT_FOUND',
    );
    assert.deepEqual(
      await hub.receive({ owner: 'place-1', hook, body, headers: signed('whsec_s', body) }),
      { handled: true },
    );
    await settle();
    assert.deepEqual(heard, []);
    assert.equal(
      await data.trusted.job.count({ where: { name: 'integrations.publish', status: 'pending' } }),
      1,
    );
    failing = false;
    await data.trusted.job.updateMany({ where: {}, data: { nextAttemptAt: new Date(0) } });
    await settle();
    assert.deepEqual(kept, [['place-1', 'evt_1']]);
    assert.deepEqual(
      heard.map((event) => [event.ownerId, event.organizationId, event.id]),
      [['place-1', 'place-1', 'evt_1']],
    );
  } finally {
    app.dispose();
    await rm(app.root, { recursive: true, force: true });
  }
});
