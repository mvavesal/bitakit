import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  collectModels,
  databaseTarget,
  generateData,
  readModels,
  ruledModels,
} from '../generate.mjs';
import { destructiveStatements, removals } from '../migrate.mjs';

async function project(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bitakit-data-test-'));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), text);
  }
  const modules = [
    { id: 'app', directory: path.join(root, 'src') },
    { id: 'notes', directory: path.join(root, 'src/plugins/notes') },
    { id: 'tags', directory: path.join(root, 'src/plugins/tags') },
  ];
  return { root, modules, shown: (file) => path.relative(root, file).split(path.sep).join('/') };
}

const note = `model Note {
  id       String        @id @default(uuid())
  title    String
  body     String?
  comments NoteComment[]
}
model NoteComment {
  id     String @id @default(uuid())
  note   Note   @relation(fields: [noteId], references: [id])
  noteId String
  text   String @map("comment_text")
  @@map("note_comments")
}
`;

test('joins the model files of every module and writes the client files once', async (t) => {
  const { root, modules } = await project({
    'src/plugins/notes/server/models/note.zmodel': note,
    'src/plugins/tags/server/models/tag.zmodel':
      'model Tag {\n  id String @id\n  noteId String?\n}\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = await generateData({ root, directory: path.join(root, 'src'), modules });
  assert.deepEqual(Object.keys(result.tables), ['Note', 'note_comments', 'Tag']);
  // A relation field has no column; a mapped column keeps its database name.
  assert.deepEqual(result.tables.note_comments, {
    model: 'NoteComment',
    owner: 'notes',
    columns: { id: 'String', noteId: 'String', comment_text: 'String' },
  });
  const folder = path.join(root, 'src/bitakit.gen.data');
  const schema = await readFile(path.join(folder, 'schema.zmodel'), 'utf8');
  // The schema joins the model files as the build ruled them: one copy per file, by module.
  assert.match(schema, /import "\.\/models\/notes\/note"/);
  assert.match(schema, /plugin policy \{\n {2}provider = "@zenstackhq\/plugin-policy"/);
  assert.match(
    schema,
    /type BitaKitRequest \{\n {2}userId {2}String\?\n {2}ownerId String\?\n\n {2}@@auth/,
  );
  assert.match(schema, /provider = "sqlite"/);
  assert.match(await readFile(path.join(folder, 'index.ts'), 'utf8'), /interface DataRegister/);
  assert.match(await readFile(path.join(folder, 'schema.ts'), 'utf8'), /NoteComment/);
  // Unchanged models: nothing is written again.
  const before = (await stat(path.join(folder, 'schema.ts'))).mtimeMs;
  await generateData({ root, directory: path.join(root, 'src'), modules });
  assert.equal((await stat(path.join(folder, 'schema.ts'))).mtimeMs, before);
});

test('two model files of one plugin relate when each imports the other', async (t) => {
  const { root, modules } = await project({
    'src/plugins/tags/server/models/tag.zmodel':
      'import "./group"\n\nmodel Tag {\n  id String @id\n  groupId String\n  group TagGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)\n}\n',
    'src/plugins/tags/server/models/group.zmodel':
      'import "./tag"\n\nmodel TagGroup {\n  id String @id\n  tags Tag[]\n}\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const { tables } = await generateData({ root, directory: path.join(root, 'src'), modules });
  assert.deepEqual(tables.Tag, {
    model: 'Tag',
    owner: 'tags',
    columns: { id: 'String', groupId: 'String' },
  });
  assert.deepEqual(Object.keys(tables).sort(), ['Tag', 'TagGroup']);
});

test('a PostgreSQL address makes a PostgreSQL schema and client', async (t) => {
  const { root, modules } = await project({
    '.env': 'DATABASE_URL=postgresql://app:secret@127.0.0.1:5432/app\n',
    'src/plugins/notes/server/models/note.zmodel': note,
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const { provider, folder } = await generateData({
    root,
    directory: path.join(root, 'src'),
    modules,
  });
  assert.equal(provider, 'postgresql');
  assert.match(
    await readFile(path.join(folder, 'schema.zmodel'), 'utf8'),
    /provider = "postgresql"/,
  );
  assert.match(await readFile(path.join(folder, 'schema.ts'), 'utf8'), /type: ["']postgresql["']/);
});

test('removes the generated folder when no module brings a model', async (t) => {
  const { root, modules } = await project({
    'src/plugins/tags/server/models/tag.zmodel': 'model Tag {\n  id String @id\n}\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  await generateData({ root, directory: path.join(root, 'src'), modules });
  await rm(path.join(root, 'src/plugins/tags/server/models/tag.zmodel'));
  await generateData({ root, directory: path.join(root, 'src'), modules });
  await assert.rejects(stat(path.join(root, 'src/bitakit.gen.data')), { code: 'ENOENT' });
});

test('a model file is checked before it reaches the schema', async (t) => {
  const check = async (files, message) => {
    const { root, modules, shown } = await project(files);
    t.after(() => rm(root, { recursive: true, force: true }));
    await assert.rejects(async () => readModels(await collectModels(modules), shown), message);
  };
  await check(
    {
      'src/plugins/notes/server/models/note.zmodel': 'model Item {\n  id String @id\n}\n',
      'src/plugins/tags/server/models/tag.zmodel': 'model Item {\n  id String @id\n}\n',
    },
    /"Item" is declared twice: src\/plugins\/notes\/server\/models\/note\.zmodel and src\/plugins\/tags\/server\/models\/tag\.zmodel/,
  );
  await check(
    {
      'src/plugins/notes/server/models/note.zmodel': note,
      'src/plugins/tags/server/models/tag.zmodel':
        'model Tag {\n  id String @id\n  note Note @relation(fields: [noteId], references: [id])\n  noteId String\n}\n',
    },
    /Tag\.note points at Note, a model of "notes"\. A plugin never relates to another plugin's table/,
  );
  await check(
    {
      'src/plugins/tags/server/models/tag.zmodel':
        'datasource db {\n  provider = "sqlite"\n  url = "file:./x.db"\n}\nmodel Tag {\n  id String @id\n}\n',
    },
    /holds models, enums and types only \(found a datasource block\)/,
  );
  // An import stays inside the module's own models.
  await check(
    {
      'src/plugins/notes/server/models/note.zmodel': note,
      'src/plugins/tags/server/models/tag.zmodel':
        'import "../../../notes/server/models/note"\nmodel Tag {\n  id String @id\n}\n',
    },
    /tag\.zmodel: import "\.\.\/\.\.\/\.\.\/notes\/server\/models\/note" leaves the models of "tags"/,
  );
  await check(
    {
      'src/plugins/tags/server/models/tag.zmodel':
        'import "./missing"\nmodel Tag {\n  id String @id\n}\n',
    },
    /import "\.\/missing" leaves the models of "tags"/,
  );
  // A table of the host itself (one that no model file declares) is as closed as another plugin's.
  await check(
    {
      'src/plugins/tags/server/models/tag.zmodel':
        'model Tag {\n  id String @id\n  workspaceId String\n  workspace Workspace @relation(fields: [workspaceId], references: [id])\n}\n',
    },
    /Tag\.workspace uses Workspace, which the model files of "tags" do not declare\. A plugin's table relates only to its own tables/,
  );
  // Another module's enum is as closed as its tables.
  await check(
    {
      'src/plugins/notes/server/models/note.zmodel': 'enum Colour {\n  red\n  blue\n}\n',
      'src/plugins/tags/server/models/tag.zmodel':
        'model Tag {\n  id String @id\n  colour Colour\n}\n',
    },
    /Tag\.colour uses Colour, declared by "notes"\. A plugin uses only what its own model files declare/,
  );
  // Two files of one module: the one that uses the other says so.
  await check(
    {
      'src/plugins/tags/server/models/tag.zmodel':
        'model Tag {\n  id String @id\n  groupId String\n  group TagGroup @relation(fields: [groupId], references: [id])\n}\n',
      'src/plugins/tags/server/models/group.zmodel':
        'import "./tag"\nmodel TagGroup {\n  id String @id\n  tags Tag[]\n}\n',
    },
    /tag\.zmodel: Tag\.group uses TagGroup from src\/plugins\/tags\/server\/models\/group\.zmodel\. Add `import "\.\/group"` at the top of the file, or keep both in one file\./,
  );
  await check(
    { 'src/plugins/tags/server/models/tag.zmodel': 'model Tag {\n  id String @id\n' },
    /tag\.zmodel: invalid ZModel/,
  );
});

test('the database is named by DATABASE_PROVIDER, the address, or defaults to a SQLite file', async (t) => {
  const { root } = await project({ '.env': 'DATABASE_URL=postgres://localhost/app\n' });
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await databaseTarget(root, {}), {
    provider: 'postgresql',
    url: 'postgres://localhost/app',
  });
  // The environment wins over the file.
  assert.equal((await databaseTarget(root, { DATABASE_URL: 'file:./x.db' })).provider, 'sqlite');
  await assert.rejects(
    databaseTarget(root, { DATABASE_PROVIDER: 'sqlite' }),
    /DATABASE_PROVIDER is "sqlite", but DATABASE_URL is a postgresql address/,
  );
  const empty = await project({});
  t.after(() => rm(empty.root, { recursive: true, force: true }));
  assert.deepEqual(await databaseTarget(empty.root, {}), {
    provider: 'sqlite',
    url: `file:${path.join(empty.root, '.data', 'app.db')}`,
  });
});

test('tables only grow', () => {
  const before = {
    Note: {
      model: 'Note',
      owner: 'notes',
      columns: { id: 'String', title: 'String', body: 'String?' },
    },
    Tag: { model: 'Tag', owner: 'tags', columns: { id: 'String' } },
  };
  // New table, new column, a column that becomes optional: fine.
  assert.deepEqual(
    removals(before, {
      Note: {
        model: 'Note',
        owner: 'notes',
        columns: { id: 'String', title: 'String?', body: 'String?', pinned: 'Boolean' },
      },
      Tag: before.Tag,
      Label: { model: 'Label', owner: 'tags', columns: { id: 'String' } },
    }),
    [],
  );
  assert.deepEqual(
    removals(before, {
      Note: {
        model: 'Note',
        owner: 'notes',
        columns: { id: 'Int', heading: 'String', body: 'String' },
      },
    }),
    [
      'Column "Note.id" (notes) would change from String to Int.',
      'Column "Note.title" (notes) would be removed, with its values.',
      'Column "Note.body" (notes) would change from String? to String.',
      'Table "Tag" (tags) would be removed, with every row in it.',
    ],
  );
  assert.deepEqual(removals(undefined, before), []);
});

test('a migration that removes or renames is recognised', () => {
  assert.deepEqual(
    destructiveStatements(
      [
        '-- DropTable (a comment that says DROP TABLE)',
        'CREATE TABLE "Tag" ("id" TEXT NOT NULL);',
        'ALTER TABLE "Note" ADD COLUMN "pinned" BOOLEAN;',
        'ALTER TABLE "Note" DROP COLUMN "body";',
        'DROP TABLE "Tag";',
        'ALTER TABLE "Note" RENAME COLUMN "title" TO "heading";',
        'ALTER TABLE "Note" RENAME TO "Notes";',
      ].join('\n'),
    ),
    [
      'ALTER TABLE "Note" DROP COLUMN "body";',
      'DROP TABLE "Tag";',
      'ALTER TABLE "Note" RENAME COLUMN "title" TO "heading";',
      'ALTER TABLE "Note" RENAME TO "Notes";',
    ],
  );
});

const owned = `// Notes of an organization; a draft is one person's.
model Note {
  id      String  @id @default(uuid())
  ownerId String // the organization
  title   String
  drafts  Draft[]

  @@owner(ownerId)
}
model Draft {
  id      String @id @default(uuid())
  note    Note   @relation(fields: [noteId], references: [id])
  noteId  String
  ownerId String @map("owner_id")
  userId  String
  text    String
  @@owner(ownerId)
  @@person(userId)
  @@map("drafts")
}
model Bookmark {
  userId String @id
  noteId String
  @@person(userId)
}
model Topic {
  id   String @id
  name String
}
type Stamp {
  at DateTime
}
`;

test('a model says whose rows it holds in one line, and the build writes its access rules', async (t) => {
  const { root, modules, shown } = await project({
    'src/plugins/notes/server/models/note.zmodel': owned,
    'src/plugins/notes/server/models/key.zmodel':
      'model Key {\n  id    String @id\n  value String\n  @@server\n}\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = await generateData({ root, directory: path.join(root, 'src'), modules });
  // A table with the @@server line is refused to every request; trusted code holds it.
  assert.equal(result.tables.Key.server, true);
  assert.equal(
    await readFile(path.join(root, 'src/bitakit.gen.data/models/notes/key.zmodel'), 'utf8'),
    "model Key {\n  id    String @id\n  value String\n  @@meta('bitakit.server', 'true')\n@@deny('all', true) }\n",
  );
  // The table record says which field and column hold the two ids; a table without a line has none.
  assert.deepEqual(result.tables.Note.rowOwner, { field: 'ownerId', column: 'ownerId' });
  assert.equal(result.tables.Note.rowPerson, undefined);
  assert.deepEqual(result.tables.drafts.rowOwner, { field: 'ownerId', column: 'owner_id' });
  assert.deepEqual(result.tables.drafts.rowPerson, { field: 'userId', column: 'userId' });
  assert.deepEqual(result.tables.Bookmark.rowPerson, { field: 'userId', column: 'userId' });
  assert.deepEqual(Object.keys(result.tables.Topic), ['model', 'owner', 'columns']);
  const folder = path.join(root, 'src/bitakit.gen.data');
  assert.deepEqual(
    JSON.parse(await readFile(path.join(folder, 'tables.json'), 'utf8')).tables,
    result.tables,
  );

  const ruled = await readFile(path.join(folder, 'models/notes/note.zmodel'), 'utf8');
  const lines = ruled.split('\n');
  // Nothing moves to another line: a message about the copy points at the same line of the file.
  assert.equal(lines.length, owned.split('\n').length);
  assert.equal(lines[3], '  ownerId String @default(auth().ownerId) // the organization');
  assert.equal(lines[7], "  @@meta('bitakit.owner', 'ownerId')");
  assert.equal(
    lines[8],
    "@@allow('all', auth().ownerId == ownerId) @@allow('post-update', auth().ownerId == ownerId) }",
  );
  assert.equal(lines[13], '  ownerId String @map("owner_id") @default(auth().ownerId)');
  assert.equal(lines[14], '  userId  String @default(auth().userId)');
  assert.equal(
    lines[19],
    "@@allow('all', auth().ownerId == ownerId && auth().userId == userId) @@allow('post-update', auth().ownerId == ownerId && auth().userId == userId) }",
  );
  assert.equal(lines[21], '  userId String @id @default(auth().userId)');
  // A table without a line is shared by the whole app; a type has no rows and no rule.
  assert.equal(
    lines[24],
    "@@allow('all', auth().userId == userId) @@allow('post-update', auth().userId == userId) }",
  );
  assert.equal(lines[28], "@@allow('all', true) }");
  assert.equal(lines[31], '}');
  // The model file itself is never changed.
  assert.equal(
    await readFile(path.join(root, 'src/plugins/notes/server/models/note.zmodel'), 'utf8'),
    owned,
  );
  const schema = await readFile(path.join(folder, 'schema.ts'), 'utf8');
  assert.match(schema, /"bitakit\.owner"/);
  assert.match(schema, /"@@allow"/);

  // An app with its own auth type says how it names the two ids, per table.
  const { files } = await readModels(await collectModels(modules), shown);
  const own = ruledModels(files, (table) =>
    table === 'drafts'
      ? { owner: 'auth().workspaceId', person: 'auth().id' }
      : { owner: 'auth().organizationId' },
  ).find((file) => file.file.endsWith('note.zmodel'));
  assert.match(
    own.text,
    /ownerId String @default\(auth\(\)\.organizationId\) \/\/ the organization/,
  );
  assert.match(
    own.text,
    /@@allow\('all', auth\(\)\.workspaceId == ownerId && auth\(\)\.id == userId\)/,
  );
  assert.match(own.text, /userId String @id @default\(auth\(\)\.userId\)/);

  // A model file that is removed leaves no ruled copy behind.
  await rm(path.join(root, 'src/plugins/notes/server/models/note.zmodel'));
  await writeFile(
    path.join(root, 'src/plugins/notes/server/models/topic.zmodel'),
    'model Topic {\n  id String @id\n}\n',
  );
  await generateData({ root, directory: path.join(root, 'src'), modules });
  await assert.rejects(stat(path.join(folder, 'models/notes/note.zmodel')), /ENOENT/);
  assert.match(
    await readFile(path.join(folder, 'models/notes/topic.zmodel'), 'utf8'),
    /@@allow\('all', true\) \}/,
  );
});

test('the owner line is checked, and a model file writes no access rule of its own', async (t) => {
  const check = async (body, message) => {
    const { root, modules, shown } = await project({
      'src/plugins/notes/server/models/note.zmodel': `model Note {\n  id String @id\n${body}\n}\n`,
    });
    t.after(() => rm(root, { recursive: true, force: true }));
    await assert.rejects(async () => readModels(await collectModels(modules), shown), message);
  };
  await check(
    '  ownerId String\n  @@server(ownerId)',
    /Note: @@server takes no field\. It says that no request reaches the table/,
  );
  await check('  ownerId String\n  @@owner(ownerId)\n  @@server', /Note: @@server stands alone/);
  await check(
    '  key Key @relation(fields: [keyId], references: [id])\n  keyId String\n}\nmodel Key {\n  id String @id\n  notes Note[]\n  @@server',
    /Note\.key points at Key, which no request reaches \(@@server\), but Note has no @@server line/,
  );
  await check(
    '  ownerId String\n  @@owner(organizationId)',
    /note\.zmodel: Note: @@owner\(organizationId\) names a field the model does not have/,
  );
  await check(
    '  ownerId String\n  @@owner("ownerId")',
    /Note: write @@owner\(<field>\) with the one field/,
  );
  await check('  ownerId String\n  @@owner()', /Note: write @@owner\(<field>\)/);
  await check(
    '  ownerId String?\n  @@owner(ownerId)',
    /Note\.ownerId: the field of @@owner holds an id, so it is a required String \(found String\?\)/,
  );
  await check(
    '  userId Int\n  @@person(userId)',
    /Note\.userId: the field of @@person holds an id/,
  );
  await check(
    '  ownerId String @default("x")\n  @@owner(ownerId)',
    /Note\.ownerId: the field of @@owner has no @default/,
  );
  await check(
    '  ownerId String\n  otherId String\n  @@owner(ownerId)\n  @@owner(otherId)',
    /Note has @@owner twice/,
  );
  await check(
    '  ownerId String\n  @@owner(ownerId)\n  @@person(ownerId)',
    /Note: @@owner and @@person name the same field \(ownerId\)/,
  );
  await check(
    "  ownerId String\n  @@allow('read', true)",
    /Note writes an access rule of its own \(@@allow\('read', true\)\)\. A model file only says whose rows/,
  );
  await check(
    "  ownerId String\n  @@deny('all', ownerId == 'x')",
    /writes an access rule of its own/,
  );
  await check("  secret String @deny('read', true)", /writes an access rule of its own \(@deny/);
  await check(
    '  ownerId String @default(auth().id)',
    /writes an access rule of its own \(@default\(auth\(\)\.id\)\)/,
  );
  await check('  ownerId String\n  @@auth', /writes an access rule of its own \(@@auth\)/);
  const file = async (text, message) => {
    const { root, modules, shown } = await project({
      'src/plugins/notes/server/models/note.zmodel': text,
    });
    t.after(() => rm(root, { recursive: true, force: true }));
    await assert.rejects(async () => readModels(await collectModels(modules), shown), message);
  };
  // A row that hangs on an owner's or a person's row carries the same line.
  const pack =
    'model Pack {\n  id String @id\n  ownerId String\n  userId String\n  items Item[]\n  LINES\n}\n';
  const item =
    'model Item {\n  id String @id\n  packId String\n  pack Pack @relation(fields: [packId], references: [id])\n  ownerId String\n  userId String\n  LINES\n}\n';
  await file(
    pack.replace('LINES', '@@owner(ownerId)') + item.replace('LINES', ''),
    /note\.zmodel: Item\.pack points at Pack, which holds the rows of an owner \(@@owner\), but Item has no @@owner line: its rows would be shared by the whole app/,
  );
  await file(
    pack.replace('LINES', '@@owner(ownerId)\n  @@person(userId)') +
      item.replace('LINES', '@@owner(ownerId)'),
    /Item\.pack points at Pack, which holds the rows of a person \(@@person\), but Item has no @@person line/,
  );
  // An owner's row points only at rows of an owner: an app may keep each owner's rows in a place of
  // their own, where a relation to a shared table could not follow.
  await file(
    pack.replace('LINES', '') + item.replace('LINES', '@@owner(ownerId)\n  @@person(userId)'),
    /Item\.pack points at Pack, which has no @@owner line, but Item holds the rows of an owner: an app may keep each owner's rows in a place of their own/,
  );
  await file(
    pack.replace('LINES', '@@person(userId)') +
      item.replace('LINES', '@@owner(ownerId)\n  @@person(userId)'),
    /Item\.pack points at Pack, which has no @@owner line/,
  );
  // A person's own row may point at a row everybody shares.
  const { root, modules, shown } = await project({
    'src/plugins/notes/server/models/note.zmodel':
      pack.replace('LINES', '') + item.replace('LINES', '@@person(userId)'),
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  await readModels(await collectModels(modules), shown);
  await file(
    'type Owned {\n  ownerId String\n  @@owner(ownerId)\n}\n',
    /Owned is a type\. @@owner belongs to a model/,
  );
  await file(
    'type BitaKitRequest {\n  id String\n}\n',
    /"BitaKitRequest" is the name the build gives the request in its access rules\. Rename the type/,
  );
});
