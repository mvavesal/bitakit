import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateBitaKit } from '@bitakit/discovery';

const here = dirname(fileURLToPath(import.meta.url));

test('the built package ships its model file where apps find it', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/setting.zmodel'), 'utf8');
  // One table per kind of holder; each says in one line whose rows it holds.
  assert.match(model, /model UserSetting \{[^}]*@@unique\(\[userId, key\]\)\s+@@person\(userId\)/);
  assert.match(
    model,
    /model OrganizationSetting \{[^}]*@@unique\(\[ownerId, key\]\)\s+@@owner\(ownerId\)/,
  );
});

test('an app that installs the package gets its table in the joined schema', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-server-settings-'));
  const put = async (name, value) => {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), value);
  };
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await put(
      'package.json',
      JSON.stringify({
        name: 'settings-test',
        type: 'module',
        dependencies: { '@bitakit/data': '^0.3.0', '@bitakit/server-settings': '^0.3.0' },
      }),
    );
    await put('bitakit.config.ts', "export default { framework: 'none' };");
    await put(
      'src/services/hello.ts',
      "import { defineService } from '@bitakit/core';\nexport default defineService(() => ({}));\n",
    );
    await generateBitaKit(root, { quiet: true });
    const folder = join(root, 'src/bitakit.gen.data');
    assert.match(
      await readFile(join(folder, 'schema.zmodel'), 'utf8'),
      /import "\.\/models\/server-settings\/setting"/,
    );
    // The app's build wrote the rules the two lines stand for.
    const ruled = await readFile(join(folder, 'models/server-settings/setting.zmodel'), 'utf8');
    assert.match(ruled, /@@allow\('all', auth\(\)\.userId == userId\)/);
    assert.match(ruled, /@@allow\('all', auth\(\)\.ownerId == ownerId\)/);
    const { tables } = JSON.parse(await readFile(join(folder, 'tables.json'), 'utf8'));
    assert.equal(tables.UserSetting.owner, 'server-settings');
    assert.deepEqual(tables.UserSetting.rowPerson, { field: 'userId', column: 'userId' });
    assert.deepEqual(Object.keys(tables.UserSetting.columns), [
      'id',
      'userId',
      'key',
      'value',
      'createdAt',
      'updatedAt',
    ]);
    assert.deepEqual(tables.OrganizationSetting.rowOwner, { field: 'ownerId', column: 'ownerId' });
    assert.deepEqual(Object.keys(tables.OrganizationSetting.columns), [
      'id',
      'ownerId',
      'key',
      'value',
      'updatedBy',
      'createdAt',
      'updatedAt',
    ]);
    // The server half is in the generated server file; its operations stay private until the app publishes them.
    const server = await readFile(join(root, 'src/bitakit.gen.server.ts'), 'utf8');
    assert.match(server, /from "@bitakit\/server-settings\/server"/);
    assert.match(server, /operations: \[\]/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
