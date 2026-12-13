import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineDatabase } from '@bitakit/data/server';
import { EmailError, emailDesignerSay, parseEmailDocument } from '../dist/index.js';
import { standardBlocks } from '../dist/blocks/index.js';
import { standardTemplates } from '../dist/templates/index.js';
import { filledEmail, renderEmail } from '../dist/render.js';
import documents from '../dist/server/services/documents.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });
const refused = (code) => (error) => error instanceof EmailError && error.code === code;

test('the standard blocks keep the ids saved emails name, and every starting email renders', async () => {
  assert.deepEqual(
    standardBlocks.map((block) => block.id).sort(),
    [
      'button',
      'columns',
      'divider',
      'footer',
      'heading',
      'image',
      'link',
      'list',
      'logo',
      'repeat',
      'rich-text',
      'spacer',
      'table',
      'text',
    ].map((name) => `email-blocks.${name}`),
  );
  assert.equal(standardTemplates.length, 6);
  for (const template of standardTemplates) {
    const html = await renderEmail(
      parseEmailDocument(JSON.stringify(template.document)),
      {},
      standardBlocks,
    );
    assert.match(html, /<html/i, template.id);
  }
  assert.equal(emailDesignerSay('emailDesigner.standardBlocks'), 'Standard blocks');
  assert.equal(emailDesignerSay('standardBlocks'), 'Standard blocks');
  assert.equal(emailDesignerSay('no.such.text'), 'no.such.text');
});

test('the store keeps versions, languages and publishing per organization; a published email is what is sent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-email-designer-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'email-designer-test',
        type: 'module',
        bitakit: { id: 'email-designer', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/email-designer.zmodel'),
      join(root, 'src/server/models/email-designer.zmodel'),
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
        definePlugin({ id: 'email-designer', services: { documents } }),
      ],
    });
    dispose = runtime.mount();
    const store = runtime.services['email-designer'].documents;
    const ada = request('ada', 'studio');
    const eve = request('eve', 'agency');
    const email = (text) => ({
      name: 'Welcome',
      payload: JSON.stringify({
        version: 1,
        subject: 'Hello {{name}}',
        preheader: '',
        direction: 'ltr',
        blocks: [{ id: 'title', type: 'email-blocks.heading', values: { text } }],
      }),
    });
    const render = (document, values) => renderEmail(document, values, standardBlocks);

    const created = await store.create(ada, 'email-templates', {
      locale: 'en',
      data: email('First {{name}}'),
    });
    assert.deepEqual([created.version, created.revision, created.publishedRevision], [1, 1, null]);
    const id = created.documentId;
    await assert.rejects(
      filledEmail(store, ada, { template: id, locale: 'en', values: { name: 'Ada' } }, render),
      refused('NOT_PUBLISHED'),
    );

    await assert.rejects(
      store.save(ada, 'email-templates', id, 'en', { expectedVersion: 7, data: email('Lost') }),
      refused('CONFLICT'),
    );
    const saved = await store.save(ada, 'email-templates', id, 'en', {
      expectedVersion: 1,
      data: email('Second {{name}}'),
    });
    assert.deepEqual([saved.version, saved.revision], [2, 2]);
    const published = await store.publish(ada, 'email-templates', id, 'en', 2);
    assert.deepEqual([published.version, published.publishedRevision], [3, 2]);

    // A later change is not sent until it is published.
    const later = await store.save(ada, 'email-templates', id, 'en', {
      expectedVersion: 3,
      data: email('Third {{name}}'),
    });
    assert.deepEqual([later.revision, later.publishedRevision], [3, 2]);
    await assert.rejects(
      filledEmail(store, ada, { template: id, locale: 'en', values: {} }, render),
      (error) => refused('VALIDATION')(error) && /name/.test(error.message),
    );
    const sent = await filledEmail(
      store,
      ada,
      { template: id, locale: 'en', values: { name: 'Ada <b>' } },
      render,
    );
    assert.equal(sent.subject, 'Hello Ada <b>');
    assert.match(sent.html, /Second Ada &lt;b&gt;/);
    assert.doesNotMatch(sent.html, /Third/);

    const history = await store.history(ada, 'email-templates', id, 'en');
    assert.deepEqual(
      history.map((entry) => [entry.revision, entry.action, entry.authorId]),
      [
        [3, 'updated', 'ada'],
        [2, 'updated', 'ada'],
        [1, 'created', 'ada'],
      ],
    );
    const restored = await store.restore(ada, 'email-templates', id, 'en', {
      expectedVersion: later.version,
      revision: 1,
    });
    assert.equal(restored.revision, 4);
    assert.match(String(restored.data.payload), /First/);
    assert.equal((await store.history(ada, 'email-templates', id, 'en'))[0].restoredFrom, 1);

    // Languages: a second one joins the same document; the same one twice is refused.
    const german = await store.create(ada, 'email-templates', {
      locale: 'de',
      documentId: id,
      data: email('Erste {{name}}'),
    });
    assert.equal(german.documentId, id);
    await assert.rejects(
      store.create(ada, 'email-templates', { locale: 'de', documentId: id, data: email('Again') }),
      refused('CONFLICT'),
    );
    assert.equal(
      (await store.list(ada, 'email-templates')).total,
      1,
      'a list without a language is the default language',
    );
    assert.equal((await store.list(ada, 'email-templates', { locale: 'de', q: 'Welc' })).total, 1);

    // Another organization sees nothing of it.
    assert.equal((await store.list(eve, 'email-templates')).total, 0);
    await assert.rejects(store.get(eve, 'email-templates', id, 'en'), refused('NOT_FOUND'));
    await assert.rejects(store.list(request('nobody'), 'email-templates'), refused('VALIDATION'));

    const unpublished = await store.unpublish(ada, 'email-templates', id, 'en', restored.version);
    assert.equal(unpublished.publishedRevision, null);
    await store.archive(ada, 'email-templates', id, 'en', unpublished.version);
    assert.equal((await store.list(ada, 'email-templates')).total, 0);
    await assert.rejects(store.get(ada, 'email-templates', id, 'en'), refused('NOT_FOUND'));
    assert.equal(
      (await store.get(ada, 'email-templates', id, 'de')).locale,
      'de',
      'the other language stays',
    );
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});

test('plugin styles create snapshots and shared blocks render with the registered catalog', async () => {
  const { applyEmailBrand, discoverEmailStyles, discoverEmailBlocks } = await import(
    '../dist/index.js'
  );
  const { discoveredFile } = await import('@bitakit/core');
  const style = {
    id: 'shop.blue',
    name: 'Blue',
    accent: '#155e75',
    foreground: '#172554',
    background: '#f1f5f9',
    paper: '#ffffff',
    buttonText: '#ffffff',
    fontFamily: 'Arial',
  };
  const [picked] = discoverEmailStyles([discoveredFile(style, 'blue', 'blue.ts')], 'shop');
  const [divider] = discoverEmailBlocks(
    [
      discoveredFile(
        { ...standardBlocks.find((item) => item.id === 'email-blocks.divider'), id: 'shop.rule' },
        'rule',
        'rule.ts',
      ),
    ],
    'shop',
  );
  const draft = applyEmailBrand(
    {
      version: 1,
      direction: 'ltr',
      subject: 'New',
      preheader: '',
      blocks: [{ id: 'one', type: 'shop.rule', values: {} }],
    },
    picked,
  );
  picked.name = 'Updated';
  assert.equal(draft.brandStyle.name, 'Blue');
  assert.match(await renderEmail(draft, {}, [...standardBlocks, divider]), /border-top/i);
  assert.throws(
    () => discoverEmailStyles([discoveredFile(style, 'red', 'red.ts')], 'shop'),
    /shop.red/,
  );
});
