import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin, defineService } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import {
  channelsFor,
  defineNotificationTopic,
  discoverNotificationTopics,
  safeNotificationLink,
} from '../dist/index.js';
import notes from '../dist/server/services/notes.js';

const here = dirname(fileURLToPath(import.meta.url));

/** A request as an operation gets it (`ctx`): who is signed in and their active organization. */
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });

test('the built package ships its table, its email and its file kind', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/inbox.zmodel'), 'utf8');
  assert.match(
    model,
    /model Notification \{[^}]*@@owner\(organizationId\)\s+@@person\(recipientId\)/,
  );
  const email = resolve(here, '../dist/contributions/system-emails/notification');
  for (const file of ['email.json', 'en.json', 'de.json'])
    JSON.parse(await readFile(join(email, file), 'utf8'));
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime, kind.from]),
    [['notification-topics', 'server', '@bitakit/inbox']],
  );
});

test('small rules: links stay inside the app, a choice wins over the default', () => {
  assert.equal(safeNotificationLink('/settings/team?tab=1'), '/settings/team?tab=1');
  for (const link of ['https://evil.example', '//evil.example', 'javascript:alert(1)', '/a b'])
    assert.equal(safeNotificationLink(link), '');
  const topic = { id: 'notes.shared', defaults: ['app'] };
  assert.deepEqual(channelsFor(undefined, topic), ['app']);
  assert.deepEqual(channelsFor({ 'notes.shared': ['email', 'app'] }, topic), ['email', 'app']);
  assert.deepEqual(channelsFor({ 'notes.shared': [] }, topic), []);
  assert.throws(() =>
    defineNotificationTopic({
      label: 'X',
      defaults: ['sms'],
      on: { event: 'x' },
      build: () => null,
    }),
  );
  const found = discoverNotificationTopics(
    [
      {
        path: 'shared',
        value: defineNotificationTopic({
          label: 'Shared',
          defaults: ['app'],
          on: { operation: 'notes.share' },
          build: () => null,
        }),
      },
    ],
    'notes',
  );
  assert.deepEqual(
    found.map((topic) => topic.id),
    ['notes.shared'],
  );
});

test('the inbox tells people where they chose, and each reads only their own notes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-inbox-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'inbox-test',
        type: 'module',
        bitakit: { id: 'inbox', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/inbox.zmodel'),
      join(root, 'src/server/models/inbox.zmodel'),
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

    // The two neighbours, as an app would have them: stored choices and system emails.
    const choices = new Map([
      ['bob', { 'inbox.topics': { 'notes.shared': ['email'] } }],
      ['carol', { 'inbox.topics': { 'notes.shared': [] } }],
    ]);
    const mails = [];
    const fired = new Map();
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
          },
        }),
        definePlugin({
          id: 'server-settings',
          services: {
            store: defineService(() => ({
              values: async (_scope, ids, keys) =>
                new Map(
                  ids
                    .filter((id) => choices.has(id))
                    .map((id) => [
                      id,
                      Object.fromEntries(keys.map((key) => [key, choices.get(id)[key]])),
                    ]),
                ),
            })),
          },
        }),
        definePlugin({
          id: 'mailer',
          services: {
            emails: defineService(
              () => ({
                address: 'https://app.example',
                send: async (mail) => (mails.push(mail), { messageId: 'm' }),
              }),
              { provides: 'system-emails' },
            ),
          },
        }),
        definePlugin({ id: 'inbox', services: { notes } }),
      ],
    });
    dispose = runtime.mount();
    const inbox = runtime.services.inbox.notes;
    const alice = request('alice', 'studio');
    const bob = request('bob', 'studio');

    // A direct note: in the app, for the named people, never the one who acted.
    assert.deepEqual(
      await inbox.notify({
        organizationId: 'studio',
        recipients: ['alice', 'bob', 'alice'],
        skip: 'bob',
        title: 'Welcome',
        link: 'https://evil.example',
      }),
      { recipients: 1, written: 1, emailed: 0, notified: ['alice'] },
    );
    let page = await inbox.list(alice);
    assert.equal(page.unread, 1);
    assert.deepEqual(
      page.items.map((item) => [item.title.text, item.link, item.read]),
      [['Welcome', '', false]],
    );
    assert.equal((await inbox.list(bob)).total, 0);
    // The same person in another organization, or without one, sees none of it.
    assert.equal((await inbox.list(request('alice', 'agency'))).total, 0);
    assert.equal(await inbox.unread(request('alice')), 0);

    // Repeats with one key fold into one unread row.
    for (let run = 1; run <= 3; run++)
      await inbox.notify({
        organizationId: 'studio',
        recipients: ['alice'],
        title: { text: 'Import failed {times} times', key: 'demo.failed', values: { times: run } },
        groupKey: 'import',
        tone: 'error',
      });
    page = await inbox.list(alice, { filter: 'unread' });
    assert.equal(page.total, 2);
    assert.deepEqual(
      [page.items[0].count, page.items[0].tone, page.items[0].title.values.times],
      [3, 'error', 3],
    );

    // Nobody marks another person's note read.
    assert.equal(await inbox.markRead(bob, [page.items[0].id]), 0);
    assert.equal(await inbox.markRead(alice, [page.items[0].id]), 1);
    assert.equal(await inbox.markRead(alice, 'all'), 1);
    assert.equal(await inbox.unread(alice), 0);

    // A topic: who gets it where is each person's choice, else the topic's default.
    inbox.audience('organization-managers', async ({ organizationId }) =>
      organizationId === 'studio' ? ['alice', 'bob', 'carol'] : [],
    );
    inbox.people(
      async (_organization, ids) =>
        new Map(ids.map((id) => [id, { email: `${id}@example.test`, locale: 'de' }])),
    );
    const release = inbox.register(
      'notes.shared',
      defineNotificationTopic({
        label: 'A note was shared',
        defaults: ['app'],
        tone: 'info',
        on: [{ operation: 'notes.share' }, { event: 'notes.shared' }],
        build: (fact) => ({
          organizationId: fact.ctx?.organization?.id ?? fact.data.organizationId,
          recipients: 'organization-managers',
          skip: fact.ctx?.user?.id,
          title: { text: '{name} shared a note', values: { name: 'Dana' } },
          body: 'Quarterly plan',
          link: '/notes/42',
        }),
      }),
    );
    assert.deepEqual(
      inbox.topics().map((topic) => [topic.id, topic.section, topic.defaults]),
      [['notes.shared', 'notes', ['app']]],
    );
    assert.equal(inbox.waitsFor({ operation: 'notes.share' }), true);
    assert.equal(inbox.waitsFor({ operation: 'notes.remove' }), false);
    await inbox.dispatch(
      { operation: 'notes.share' },
      { operation: 'notes.share', ctx: request('dana', 'studio') },
    );
    // alice: the default (app); bob: by email only; carol: switched it off.
    assert.equal(
      (await inbox.list(alice, { filter: 'unread' })).items[0].title.text,
      '{name} shared a note',
    );
    assert.equal((await inbox.list(alice, { filter: 'unread' })).items[0].tone, 'info');
    assert.equal(await inbox.unread(bob), 0);
    assert.equal(await inbox.unread(request('carol', 'studio')), 0);
    assert.deepEqual(mails, [
      {
        id: 'inbox.notification',
        to: 'bob@example.test',
        values: {
          title: 'Dana shared a note',
          body: 'Quarterly plan',
          link: 'https://app.example/notes/42',
        },
        locale: ['de'],
        scope: { organizationId: 'studio' },
      },
    ]);

    // An event fires the same topic.
    fired.set('before', await inbox.unread(alice));
    await inbox.dispatch(
      { event: 'notes.shared' },
      { event: 'notes.shared', data: { organizationId: 'studio' } },
    );
    assert.equal(await inbox.unread(alice), fired.get('before') + 1);

    // A topic that fails is logged and does not throw; an unknown audience is such a failure.
    const failing = inbox.register(
      'notes.broken',
      defineNotificationTopic({
        label: 'Broken',
        defaults: ['app'],
        on: { operation: 'notes.break' },
        build: () => ({ organizationId: 'studio', recipients: 'nobody-knows', title: 'x' }),
      }),
    );
    const logged = [];
    const original = console.error;
    console.error = (...parts) => logged.push(parts.join(' '));
    try {
      await inbox.dispatch({ operation: 'notes.break' }, { operation: 'notes.break' });
    } finally {
      console.error = original;
    }
    assert.match(logged.join('\n'), /Notification topic "notes.broken" failed/);
    failing();
    release();
    assert.deepEqual(inbox.topics(), []);

    // Old notes go; when a person or an organization goes, their notes go with them.
    assert.equal(await inbox.cleanup(90), 0);
    assert.equal(await inbox.cleanup(-1), 4);

    // Two topics of one event: one emit gives each topic's note once, not once per topic.
    const paid = (id, label) =>
      inbox.register(
        id,
        defineNotificationTopic({
          label,
          defaults: ['app'],
          on: { event: 'shop.paid' },
          build: (fact) => ({
            organizationId: fact.data.organizationId,
            recipients: 'organization-managers',
            title: label,
          }),
        }),
      );
    const releasePaid = [paid('shop.paid', 'Paid'), paid('shop.receipt', 'Receipt sent')];
    const beforePaid = await inbox.unread(alice);
    await runtime.events.emit('shop.paid', { organizationId: 'studio' });
    for (let wait = 0; wait < 50 && (await inbox.unread(alice)) < beforePaid + 2; wait += 1)
      await new Promise((resolve) => setTimeout(resolve, 10));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(await inbox.unread(alice), beforePaid + 2);
    for (const release of releasePaid) release();
    // alice, bob and carol, two notes each; the next part starts without notes again.
    assert.equal(await inbox.cleanup(-1), 6);

    // Places: a note about a place reaches only people who may open it, each chooses per place,
    // and the bell shows it only while they still may.
    const open = new Map([
      ['alice', ['north']],
      ['bob', ['north', 'south']],
    ]);
    const heard = [];
    const stopHearing = inbox.onNotified((organizationId, ids) =>
      heard.push([organizationId, [...ids]]),
    );
    const removePlaces = inbox.addPlaces({
      noun: 'workspace',
      open: async ({ personId }) =>
        (open.get(personId) ?? []).map((id) => ({ id, name: id.toUpperCase() })),
      members: async ({ place }) =>
        [...open].filter(([, ids]) => ids.includes(place)).map(([id]) => id),
      link: (place, link) => `/open?place=${place}&next=${encodeURIComponent(link)}`,
    });
    choices.set('bob', { 'inbox.places': { south: { off: true } } });
    const placed = inbox.register(
      'notes.placed',
      defineNotificationTopic({
        label: 'Placed',
        level: 'place',
        defaults: ['app'],
        icon: 'document',
        on: { event: 'notes.placed' },
        build: (fact) => ({
          organizationId: 'studio',
          recipients: ['alice', 'bob', 'carol'],
          place: fact.data.place,
          title: 'In a place',
          link: '/notes/7',
        }),
      }),
    );
    for (const place of ['north', 'south'])
      await inbox.dispatch({ event: 'notes.placed' }, { event: 'notes.placed', data: { place } });
    // north: alice and bob (carol may not open it); south: only bob may, and he switched it off.
    assert.deepEqual(heard, [['studio', ['alice', 'bob']]]);
    assert.deepEqual(
      (await inbox.list(alice)).items.map((item) => [item.place?.name, item.icon, item.link]),
      [['NORTH', 'document', '/open?place=north&next=%2Fnotes%2F7']],
    );
    assert.equal(inbox.topics().find((topic) => topic.id === 'notes.placed')?.level, 'place');
    assert.deepEqual(
      channelsFor(
        undefined,
        { id: 'x', defaults: ['app'], level: 'place' },
        { id: 'south', choices: { south: { off: true } } },
      ),
      [],
    );
    // alice loses north: the note is neither shown nor counted.
    open.set('alice', []);
    assert.equal(await inbox.unread(alice), 0);
    assert.equal((await inbox.list(alice)).total, 0);
    // An app that sends mail its own way gets the email with the place and the in-app path that
    // opens inside it (as in the bell).
    const sent = [];
    const stopEmails = inbox.emails(async (email) => (sent.push(email), true));
    const mailed = inbox.register(
      'notes.mailed',
      defineNotificationTopic({
        label: 'Mailed',
        level: 'place',
        defaults: ['email'],
        on: { event: 'notes.mailed' },
        build: () => ({
          organizationId: 'studio',
          recipients: ['bob'],
          place: 'north',
          title: 'Hi',
          link: '/notes/8',
          sender: { id: 'team' },
        }),
      }),
    );
    await inbox.dispatch({ event: 'notes.mailed' }, { event: 'notes.mailed' });
    assert.deepEqual(sent, [
      {
        id: 'inbox.notification',
        to: 'bob@example.test',
        values: { title: 'Hi', body: null },
        path: '/open?place=north&next=%2Fnotes%2F8',
        locale: ['de'],
        scope: { organizationId: 'studio', place: 'north' },
        sender: { id: 'team' },
      },
    ]);
    mailed();
    stopEmails();
    placed();
    removePlaces();
    stopHearing();
    // Without places named, a note about a place shows to nobody (bob may open both, but who says so now?).
    assert.equal(await inbox.unread(bob), 0);
    assert.equal(await inbox.cleanup(-1), 2);
    await inbox.notify({ organizationId: 'studio', recipients: ['alice', 'bob'], title: 'Bye' });
    const data = runtime.services.host.database;
    assert.deepEqual(await data.removePerson('alice'), { Notification: 1 });
    assert.deepEqual(await data.removeOwner('studio'), { Notification: 1 });
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
