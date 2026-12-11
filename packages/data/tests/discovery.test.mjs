import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateBitaKit } from '@bitakit/discovery';

test('BitaKit generation joins the models of the app and of every plugin folder, switched-off ones too', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-data-discovery-'));
  const put = async (name, value) => {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), value);
  };
  try {
    await symlink(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../node_modules'),
      join(root, 'node_modules'),
    );
    await put(
      'package.json',
      JSON.stringify({
        name: 'data-test',
        type: 'module',
        dependencies: { '@bitakit/data': '^0.3.0' },
      }),
    );
    // A switched-off plugin keeps its tables: switching off never loses data.
    await put(
      'bitakit.config.ts',
      "export default { framework: 'none', plugins: { overrides: { tags: { enabled: false } } } };",
    );
    await put('src/server/models/audit.zmodel', 'model AuditEntry {\n  id String @id\n}\n');
    await put('src/plugins/notes/server/models/note.zmodel', 'model Note {\n  id String @id\n}\n');
    await put('src/plugins/tags/server/models/tag.zmodel', 'model Tag {\n  id String @id\n}\n');
    await generateBitaKit(root, { quiet: true });
    const folder = join(root, 'src/bitakit.gen.data');
    const schema = await readFile(join(folder, 'schema.zmodel'), 'utf8');
    assert.match(schema, /import "\.\/models\/app\/audit"/);
    assert.match(schema, /import "\.\/models\/notes\/note"/);
    assert.match(schema, /import "\.\/models\/tags\/tag"/);
    const { tables } = JSON.parse(await readFile(join(folder, 'tables.json'), 'utf8'));
    assert.deepEqual(
      Object.fromEntries(Object.entries(tables).map(([table, value]) => [table, value.owner])),
      { AuditEntry: 'app', Note: 'notes', Tag: 'tags' },
    );
    // A broken model file stops generation and names the file.
    await put('src/plugins/notes/server/models/note.zmodel', 'model Tag {\n  id String @id\n}\n');
    await assert.rejects(
      generateBitaKit(root, { quiet: true }),
      /"Tag" is declared twice: src\/plugins\/notes\/server\/models\/note\.zmodel and src\/plugins\/tags\/server\/models\/tag\.zmodel/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
