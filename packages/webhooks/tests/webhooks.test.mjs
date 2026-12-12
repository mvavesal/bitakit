import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { discoverJobs } from '@bitakit/jobs';
import jobsPlugin from '@bitakit/jobs/server';
import { defineSecrets } from '@bitakit/secrets/server';
import {
  assertTarget,
  checkTarget,
  classifyAddress,
  signedHeaders,
  TargetRefusedError,
  verifySignature,
} from '../dist/delivery.js';
import { defineWebhookEvent, discoverWebhookEvents } from '../dist/index.js';
import serverPlugin from '../dist/server.js';
import deliver from '../dist/server/contributions/jobs/deliver.js';
import endpoints from '../dist/server/services/endpoints.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });

test('the built package ships its tables, its permission, its file kind and the safe delivery', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/webhooks.zmodel'), 'utf8');
  assert.match(model, /model Webhook \{[^}]*@@owner\(ownerId\)/);
  assert.match(model, /model WebhookDelivery \{[^}]*@@owner\(ownerId\)/);
  const permissions = await readFile(resolve(here, '../dist/plugin.permissions.json'), 'utf8');
  assert.match(permissions.replace(/\s/g, ''), /"webhooks":\["manage"\]/);
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime]),
    [['webhook-events', 'server']],
  );
  // The built server half brings the delivery job as a file of the jobs package's kind.
  assert.deepEqual(
    serverPlugin().contributions.jobs.map((job) => job.id),
    ['webhooks.deliver'],
  );
  const event = defineWebhookEvent({
    label: 'Note shared',
    on: { operation: 'notes.share' },
    build: () => null,
  });
  assert.deepEqual(
    discoverWebhookEvents([{ path: 'shared', value: event }], 'notes').map((found) => found.id),
    ['notes.shared'],
  );

  // The guard: https only in production; private and local addresses never; loopback in development.
  assert.equal(checkTarget('https://example.com/hook', { allowLoopback: false }).ok, true);
  assert.equal(checkTarget('http://example.com/hook', { allowLoopback: false }).ok, false);
  assert.equal(checkTarget('https://10.0.0.8/hook', { allowLoopback: true }).ok, false);
  assert.equal(checkTarget('https://user:pw@example.com/', { allowLoopback: false }).ok, false);
  assert.equal(checkTarget('http://127.0.0.1:9/hook', { allowLoopback: true }).ok, true);
  assert.equal(checkTarget('http://127.0.0.1:9/hook', { allowLoopback: false }).ok, false);
  assert.throws(
    () => assertTarget('http://169.254.169.254/', { allowLoopback: true }),
    TargetRefusedError,
  );
  assert.equal(classifyAddress('192.168.1.4'), 'blocked');
  assert.equal(classifyAddress('::1'), 'loopback');
  // Signing: the app's own header names; a changed body or an old timestamp does not verify.
  const headers = signedHeaders({
    secret: 'whsec_x',
    event: 'ping',
    deliveryId: 'd1',
    body: '{}',
    prefix: 'x-acme',
    now: 1_000_000,
  });
  assert.equal(headers['x-acme-event'], 'ping');
  const signed = { timestamp: headers['x-acme-timestamp'], signature: headers['x-acme-signature'] };
  assert.equal(verifySignature('whsec_x', { ...signed, body: '{}', now: 1_000_000 }), true);
  assert.equal(verifySignature('whsec_x', { ...signed, body: '{ }', now: 1_000_000 }), false);
  assert.equal(
    verifySignature('whsec_x', { ...signed, body: '{}', now: 1_000_000 + 600_000 }),
    false,
  );
});

test('an organization’s webhooks receive the events they listen to, signed, retried and recorded', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-webhooks-'));
  const received = [];
  let answer = 200;
  const receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      received.push({ path: req.url, headers: req.headers, body });
      res.writeHead(answer, { 'content-type': 'text/plain' }).end(answer === 200 ? 'ok' : 'broken');
    });
  });
  await new Promise((done) => receiver.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${receiver.address().port}`;
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'webhooks-test',
        type: 'module',
        bitakit: { id: 'webhooks', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/webhooks.zmodel'),
      join(root, 'src/server/models/webhooks.zmodel'),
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
            secrets: defineSecrets({ key: 'k'.repeat(48) }),
          },
        }),
        jobsPlugin(),
        // The service alone: a test runtime takes no server operations.
        definePlugin({
          id: 'webhooks',
          services: { endpoints },
          contributions: { jobs: discoverJobs([{ value: deliver, path: 'deliver' }], 'webhooks') },
        }),
      ],
      configOverrides: { jobs: { timer: false } },
    });
    dispose = runtime.mount();
    const hooks = runtime.services.webhooks.endpoints;
    const queue = runtime.services.jobs.queue;
    const data = runtime.services.host.database;
    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');
    // An event starts its jobs by itself (`kick`); wait until none is being worked on.
    const settle = async () => {
      for (let round = 0; round < 200; round++) {
        await queue.drain();
        const busy = await data.trusted.job.count({ where: { leaseOwner: { not: null } } });
        if (!busy) return;
        await new Promise((done) => setTimeout(done, 15));
      }
      throw new Error('The jobs did not settle.');
    };

    const release = hooks.register(
      'notes.shared',
      defineWebhookEvent({
        label: 'Note shared',
        on: { operation: 'notes.share' },
        build: ({ input, ctx }) =>
          ctx?.organization
            ? { organizationId: ctx.organization.id, data: { title: input.title } }
            : null,
      }),
    );
    assert.deepEqual(hooks.events(), [{ event: 'notes.shared', label: 'Note shared' }]);
    assert.equal(hooks.waitsFor('notes.share'), true);

    // Managing: the secret is answered once; a wrong event or address is refused.
    const made = await hooks.create(alice, {
      name: 'Studio site',
      url: `${address}/studio`,
      events: ['notes.shared'],
    });
    assert.match(made.secret, /^whsec_/);
    assert.equal('secret' in made.webhook, false);
    const stored = await data.trusted.webhook.findFirst({ where: { id: made.webhook.id } });
    assert.match(stored.secret, /^v1\./, 'the secret is stored sealed');
    assert.equal(stored.secret.includes(made.secret), false);
    await assert.rejects(
      hooks.create(alice, { name: 'x', url: address, events: ['notes.unknown'] }),
      /no event/,
    );
    await assert.rejects(
      hooks.create(alice, { name: 'x', url: 'https://192.168.0.2/', events: ['*'] }),
      (error) =>
        error.code === 'BAD_REQUEST' &&
        error.reason === 'WEBHOOK_TARGET' &&
        /Private or local/.test(error.message),
    );
    await assert.rejects(
      hooks.create(request('dave'), { name: 'x', url: address, events: ['*'] }),
      /belongs to an organization/,
    );
    const other = await hooks.create(carol, {
      name: 'Agency',
      url: `${address}/agency`,
      events: ['*'],
    });
    assert.deepEqual(
      (await hooks.list(alice)).map((hook) => hook.name),
      ['Studio site'],
    );
    await assert.rejects(
      hooks.update(carol, made.webhook.id, { name: 'Mine now', url: address, events: ['*'] }),
      /no longer exists/,
    );

    // An event: only the organization it belongs to hears it; signed with that webhook's secret.
    await hooks.observed(
      { operation: 'notes.share' },
      { operation: 'notes.share', input: { title: 'Plan' }, ctx: alice },
    );
    await settle();
    assert.deepEqual(
      received.map((call) => call.path),
      ['/studio'],
    );
    const first = received[0];
    const envelope = JSON.parse(first.body);
    assert.deepEqual(
      [envelope.event, envelope.organizationId, envelope.data],
      ['notes.shared', 'studio', { title: 'Plan' }],
    );
    assert.equal(first.headers['x-webhook-delivery'], envelope.id);
    const proof = {
      timestamp: first.headers['x-webhook-timestamp'],
      signature: first.headers['x-webhook-signature'],
      body: first.body,
    };
    assert.equal(verifySignature(made.secret, proof), true);
    assert.equal(verifySignature(other.secret, proof), false);
    let log = await hooks.deliveries(alice, made.webhook.id);
    assert.deepEqual(
      log.items.map((item) => [item.event, item.state, item.attempts, item.httpStatus]),
      [['notes.shared', 'sent', 1, 200]],
    );
    assert.deepEqual((await hooks.list(alice))[0].lastDelivery.ok, true);

    // A receiver that fails: the delivery waits for its next try and says why.
    answer = 500;
    assert.equal(await hooks.emit('studio', 'notes.shared', { title: 'Budget' }), 1);
    await settle();
    log = await hooks.deliveries(alice, made.webhook.id);
    assert.deepEqual(
      [log.items[0].state, log.items[0].attempts, log.items[0].httpStatus, log.items[0].error],
      ['waiting', 1, 500, 'HTTP 500'],
    );
    assert.equal((await hooks.list(alice))[0].lastDelivery.ok, false);
    const waiting = await queue.find('webhooks.deliver', log.items[0].id, 'studio');
    assert.deepEqual(
      [waiting.status, waiting.attempts],
      ['pending', 1],
      'the job is tried again later',
    );

    // Test, resend, a new secret, pause.
    answer = 200;
    const ping = await hooks.test(alice, made.webhook.id);
    assert.deepEqual([ping.event, ping.state, ping.httpStatus], ['ping', 'sent', 200]);
    const again = await hooks.resend(alice, log.items[0].id);
    await settle();
    log = await hooks.deliveries(alice, made.webhook.id);
    const resent = log.items.find((item) => item.id === again.id);
    assert.deepEqual([resent.state, resent.redeliveryOf != null], ['sent', true]);
    await assert.rejects(hooks.resend(carol, log.items[0].id), /no longer exists/);
    const renewed = await hooks.renewSecret(alice, made.webhook.id);
    received.length = 0;
    await hooks.test(alice, made.webhook.id);
    const after = {
      timestamp: received[0].headers['x-webhook-timestamp'],
      signature: received[0].headers['x-webhook-signature'],
      body: received[0].body,
    };
    assert.equal(verifySignature(renewed.secret, after), true);
    assert.equal(verifySignature(made.secret, after), false);
    await hooks.update(alice, made.webhook.id, {
      name: 'Studio site',
      url: `${address}/studio`,
      events: ['notes.shared'],
      status: 'paused',
    });
    assert.equal(await hooks.emit('studio', 'notes.shared', { title: 'Quiet' }), 0);

    // Removing takes what was sent with it; an organization that goes takes its webhooks.
    release();
    assert.equal(await hooks.cleanup(), 0);
    await hooks.remove(alice, made.webhook.id);
    assert.equal(await data.trusted.webhookDelivery.count({ where: { ownerId: 'studio' } }), 0);
    const gone = await data.removeOwner('agency');
    assert.equal(gone.Webhook, 1);
  } finally {
    dispose?.();
    await new Promise((done) => receiver.close(done));
    await rm(root, { recursive: true, force: true });
  }
});

test('an app whose rows belong to another owner (a workspace) still delivers signed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-webhooks-owner-'));
  const received = [];
  const receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    });
  });
  await new Promise((done) => receiver.listen(0, '127.0.0.1', done));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'webhooks-owner-test',
        type: 'module',
        bitakit: { id: 'webhooks', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/webhooks.zmodel'),
      join(root, 'src/server/models/webhooks.zmodel'),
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
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            // The app groups rows by workspace, not by organization.
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') }), {
              owner: (ctx) => (ctx.organization ? `${ctx.organization.id}:workspace-1` : undefined),
            }),
            secrets: defineSecrets({ key: 'k'.repeat(48) }),
          },
        }),
        jobsPlugin(),
        definePlugin({
          id: 'webhooks',
          services: { endpoints },
          contributions: { jobs: discoverJobs([{ value: deliver, path: 'deliver' }], 'webhooks') },
        }),
      ],
      configOverrides: { jobs: { timer: false } },
    });
    dispose = runtime.mount();
    const hooks = runtime.services.webhooks.endpoints;
    const data = runtime.services.host.database;
    const alice = request('alice', 'studio');

    const made = await hooks.create(alice, {
      name: 'Workspace hook',
      url: `http://127.0.0.1:${receiver.address().port}/hook`,
      events: ['*'],
    });
    const row = await data.trusted.webhook.findFirst({ where: { id: made.webhook.id } });
    assert.equal(row.ownerId, 'studio:workspace-1');
    // "Send test" opens the secret with the row's owner: sealed for the same owner, it is sent.
    const delivery = await hooks.test(alice, made.webhook.id);
    assert.equal(delivery.state, 'sent', delivery.error ?? '');
    assert.equal(received.length, 1);
    const proof = {
      timestamp: received[0].headers['x-webhook-timestamp'],
      signature: received[0].headers['x-webhook-signature'],
      body: received[0].body,
    };
    assert.equal(verifySignature(made.secret, proof), true);
  } finally {
    dispose?.();
    await new Promise((done) => receiver.close(done));
    await rm(root, { recursive: true, force: true });
  }
});
