import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { OperationError } from '@bitakit/core/server';
import { defineDatabase } from '@bitakit/data/server';
import { fileResponse, filesHandler } from '../dist/handler.js';
import { assertStorageKey, cleanFileName, imageSize, sniffMime } from '../dist/index.js';
import serverPlugin from '../dist/server.js';
import local from '../dist/server/contributions/storage-providers/local.js';
import store from '../dist/server/services/store.js';

const here = dirname(fileURLToPath(import.meta.url));
const request = (user, organization) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user },
    ...(organization ? { organization: { id: organization }, member: null } : {}),
  });
/** A 1×1 PNG. */
const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);
const text = (value) => new TextEncoder().encode(value);

test('the built package ships its table, its provider and the rules a file is taken and given by', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/files.zmodel'), 'utf8');
  assert.match(model, /model StoredFile \{[^}]*@@owner\(ownerId\)/);
  assert.deepEqual(
    serverPlugin().contributions['storage-providers'].map((provider) => provider.id),
    ['files.local'],
    'the package brings its own provider as a file',
  );
  // The type comes from the bytes; a page is never taken as text.
  assert.equal(sniffMime(png), 'image/png');
  assert.deepEqual(imageSize(png, 'image/png'), { width: 1, height: 1 });
  assert.equal(sniffMime(text('hello')), 'text/plain');
  assert.equal(sniffMime(text('<!doctype html><script>alert(1)</script>')), null);
  assert.equal(sniffMime(Uint8Array.from([0, 1, 2, 3])), null);
  assert.equal(cleanFileName('../../etc/passwd'), 'passwd');
  assert.equal(cleanFileName('C:\\temp\\re\u0000port.pdf'), 'report.pdf');
  assert.equal(cleanFileName('..'), 'file');
  assert.throws(() => assertStorageKey('o/../x'), /Invalid storage key/);
  assert.throws(() => assertStorageKey('/abs'), /Invalid storage key/);

  // How a file leaves: never sniffed again, sandboxed, SVG only as a download.
  const get = new Request('http://app.test/api/files/x');
  const image = fileResponse(get, { name: 'dot.png', mime: 'image/png', checksum: 'abc' }, png);
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
  assert.match(image.headers.get('content-security-policy'), /sandbox/);
  assert.match(image.headers.get('content-disposition'), /^inline; filename="dot\.png"/);
  const svg = fileResponse(get, { name: 'logo.svg', mime: 'image/svg+xml', checksum: 'abc' }, png);
  assert.match(svg.headers.get('content-disposition'), /^attachment/);
  const again = new Request('http://app.test/api/files/x', {
    headers: { 'if-none-match': '"abc"' },
  });
  assert.equal(
    fileResponse(again, { name: 'dot.png', mime: 'image/png', checksum: 'abc' }, png).status,
    304,
  );
});

test('an organization’s files: kept once, read by its members only, removed with their bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-files-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'files-test',
        type: 'module',
        bitakit: { id: 'files', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    await cp(
      resolve(here, '../src/server/models/files.zmodel'),
      join(root, 'src/server/models/files.zmodel'),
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
    const directory = join(root, 'kept');
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
          },
        }),
        definePlugin({ id: 'files', services: { store } }),
      ],
      configOverrides: { files: { config: { directory }, maxBytes: 4096 } },
    });
    dispose = runtime.mount();
    const files = runtime.services.files.store;
    const data = runtime.services.host.database;
    files.register('files.local', local);
    assert.deepEqual(files.providers(), [{ id: 'files.local', label: 'Local disk', chosen: true }]);
    const alice = request('alice', 'studio');
    const carol = request('carol', 'agency');
    const onDisk = async () =>
      (await readdir(directory, { recursive: true })).filter((name) =>
        /\/f\/[0-9a-f-]{36}$/.test(name),
      );

    const kept = await files.put(alice, { name: '../dot.png', bytes: png });
    assert.deepEqual(
      [kept.name, kept.mime, kept.size, kept.width, kept.height],
      ['dot.png', 'image/png', png.byteLength, 1, 1],
    );
    assert.equal('key' in kept || 'storage' in kept, false, 'where the bytes lie is not shown');
    assert.deepEqual(await onDisk(), [`o/studio/f/${kept.id}`]);
    const read = await files.read(alice, kept.id);
    assert.deepEqual([...read.body], [...png]);
    // Another organization, or nobody's: the file does not exist for them.
    await assert.rejects(files.read(carol, kept.id), (error) => error.reason === 'FILE_NOT_FOUND');
    await assert.rejects(
      files.read(request('dave'), kept.id),
      (error) => error.reason === 'FILE_NOT_FOUND',
    );
    assert.equal((await files.list(carol)).total, 0);
    assert.equal((await files.list(alice)).total, 1);

    // Refused: a page, an unknown kind, nothing, too much.
    await assert.rejects(
      files.put(alice, { name: 'x.txt', bytes: text('<html><script>1</script>') }),
      (error) => error.reason === 'FILE_TYPE',
    );
    await assert.rejects(
      files.put(alice, { name: 'x.bin', bytes: Uint8Array.from([0, 1, 2]) }),
      (error) => error.reason === 'FILE_TYPE',
    );
    await assert.rejects(
      files.put(alice, { name: 'x', bytes: new Uint8Array() }),
      (error) => error.reason === 'FILE_EMPTY',
    );
    await assert.rejects(
      files.put(alice, { name: 'big.txt', bytes: text('a'.repeat(5000)) }),
      (error) => error.code === 'PAYLOAD_TOO_LARGE',
    );
    assert.equal((await onDisk()).length, 1, 'a refused file leaves nothing behind');

    // The route: the app's own identity decides; bytes in and out.
    const server = {
      async call(id, input, incoming, options) {
        assert.equal(options.exposedOnly, false);
        const who = incoming.headers.get('x-test-user');
        if (!who) throw new OperationError('UNAUTHORIZED', 'Sign in to continue.');
        const ctx = who === 'carol' ? carol : alice;
        return id === 'files.put' ? files.put(ctx, input) : files.read(ctx, input.id);
      },
    };
    const route = filesHandler(server, { maxBytes: 4096 });
    const base = 'http://app.test/api/files';
    const upload = (headers, body) =>
      route.POST(new Request(base, { method: 'POST', headers, body }));
    let answer = await upload(
      {
        'x-test-user': 'alice',
        'x-file-name': encodeURIComponent('Bericht ä.txt'),
        origin: 'http://app.test',
      },
      'Guten Tag',
    );
    assert.equal(answer.status, 201);
    const note = (await answer.json()).data;
    assert.deepEqual([note.name, note.mime], ['Bericht ä.txt', 'text/plain']);
    const form = new FormData();
    form.set('file', new File([png], 'form.png'));
    answer = await upload({ 'x-test-user': 'alice', origin: 'http://app.test' }, form);
    assert.equal(answer.status, 201);
    assert.equal((await answer.json()).data.name, 'form.png');
    assert.equal(
      (await upload({ 'x-test-user': 'alice', origin: 'https://evil.test' }, 'x')).status,
      403,
    );
    assert.equal((await upload({ origin: 'http://app.test' }, 'x')).status, 401);
    assert.equal(
      (await upload({ 'x-test-user': 'alice', origin: 'http://app.test' }, 'a'.repeat(5000)))
        .status,
      413,
    );
    answer = await route.GET(
      new Request(`${base}/${note.id}/anything.txt`, { headers: { 'x-test-user': 'alice' } }),
    );
    assert.equal(answer.status, 200);
    assert.equal(await answer.text(), 'Guten Tag');
    assert.match(
      answer.headers.get('content-disposition'),
      /^attachment; .*filename\*=UTF-8''Bericht%20%C3%A4\.txt/,
    );
    assert.equal(
      (await route.GET(new Request(`${base}/${note.id}`, { headers: { 'x-test-user': 'carol' } })))
        .status,
      404,
    );
    assert.equal(
      (await route.GET(new Request(`${base}/nothing`, { headers: { 'x-test-user': 'alice' } })))
        .status,
      404,
    );
    assert.equal(
      (
        await route.HEAD(
          new Request(`${base}/${note.id}`, {
            method: 'HEAD',
            headers: { 'x-test-user': 'alice' },
          }),
        )
      ).status,
      200,
    );

    // Usage, removal, and an organization that goes.
    assert.deepEqual(await files.usage('studio'), { files: 3, bytes: png.byteLength * 2 + 9 });
    await assert.rejects(
      files.remove(carol, kept.id),
      (error) => error.reason === 'FILE_NOT_FOUND',
    );
    await files.remove(alice, kept.id);
    await assert.rejects(files.read(alice, kept.id), (error) => error.reason === 'FILE_NOT_FOUND');
    assert.equal((await onDisk()).includes(`o/studio/f/${kept.id}`), false, 'the bytes are gone');
    assert.equal((await files.list(alice)).total, 2);
    await files.put(carol, { name: 'a.png', bytes: png });
    assert.equal(await files.purge('agency'), 1);
    assert.deepEqual(await data.removeOwner('agency'), { StoredFile: 1 });
    assert.equal((await onDisk()).length, 2);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});
