import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { format } from 'prettier';
import { setUpPackages } from '../src/index.mjs';
import { withGrants, withPublished } from '../src/setup.mjs';
import { bitakit, nextApp, project, write } from './helpers.mjs';

const read = (root, file) => readFile(path.join(root, file), 'utf8');
const missing = (root, file) => assert.rejects(access(path.join(root, file)), file);
const style = { parser: 'typescript', singleQuote: true, trailingComma: 'all', printWidth: 100 };

test('withPublished adds the plugins to server.publish and leaves the rest as written', async () => {
  const added = (source, ...plugins) => withPublished(source, plugins)?.text;
  assert.equal(
    added('export default {};\n', 'billing'),
    "export default { server: { publish: ['billing.*'] } };\n",
  );
  assert.equal(
    added("export default defineBitaKit({ server: { endpoint: '/api/x' } });\n", 'billing'),
    "export default defineBitaKit({ server: { endpoint: '/api/x', publish: ['billing.*'] } });\n",
  );
  // An entry of its own on a line of its own, and a comment beside the last one stays there.
  assert.equal(
    added(
      "export default {\n  server: {\n    publish: [\n      'notes.*', // ours\n    ],\n  },\n};\n",
      'billing',
      'plans',
    ),
    "export default {\n  server: {\n    publish: [\n      'notes.*', // ours\n      'billing.*',\n      'plans.*',\n    ],\n  },\n};\n",
  );
  assert.equal(
    added("export default {\n    framework: 'next' // fixed\n};\n", 'billing'),
    "export default {\n    framework: 'next', // fixed\n    server: { publish: ['billing.*'] },\n};\n",
  );
  // A plugin the app lists already is its own decision, also when it lists single operations.
  const own = "export default { server: { publish: ['billing.plans', 'notes.*'] } };\n";
  assert.deepEqual(withPublished(own, ['billing', 'notes']), { text: own, added: [] });
  // A list too long for its line opens up, as a formatter writes it.
  const many = Array.from({ length: 9 }, (_, index) => `feature-${index}`);
  const long = added("export default defineBitaKit({ framework: 'next' });\n", ...many);
  assert.equal(long, await format(long, style));
  assert.match(long, /\n {4}publish: \[\n {6}'feature-0\.\*',\n/);
  // Not editable: the caller prints the line to write by hand.
  for (const source of [
    'export default config;\n',
    'export default { server };\n',
    'export default { ...shared };\n',
    'export default { server: { publish: shared } };\n',
  ])
    assert.equal(added(source, 'billing'), undefined, source);
});

test('withGrants gives owner and admin what packages declare and never changes a decision', async () => {
  const roles = `import { defineRoles } from '@bitakit/core';

export default defineRoles({
  owner: { standard: 'owner', grants: { settings: ['manage'] } },
  admin: { standard: 'admin' },
  member: { standard: 'member' },
});
`;
  const granted = withGrants(roles, { billing: ['manage', 'read'], files: ['manage'] });
  assert.deepEqual(granted.added, ['billing', 'files']);
  assert.match(
    granted.text,
    /owner: \{\n {4}standard: 'owner',\n {4}grants: \{ settings: \['manage'\], billing: \['manage', 'read'\], files: \['manage'\] \},\n {2}\},/,
  );
  assert.match(
    granted.text,
    /admin: \{ standard: 'admin', grants: \{ billing: \['read'\], files: \['manage'\] \} \},/,
    'an administrator reads a plan and does not pay for it',
  );
  assert.match(granted.text, /member: \{ standard: 'member' \},/);
  assert.equal(granted.text, await format(granted.text, style));
  // A resource one role holds already is decided, for every role.
  const decided =
    "export default { owner: { standard: 'owner' }, clerk: { grants: { billing: ['read'] } } };\n";
  assert.deepEqual(withGrants(decided, { billing: ['manage', 'read'] }), {
    text: decided,
    added: [],
  });
  assert.equal(
    withGrants(decided, { 'price-list': ['edit'] }).text,
    "export default {\n  owner: { standard: 'owner', grants: { 'price-list': ['edit'] } },\n  clerk: { grants: { billing: ['read'] } },\n};\n",
  );
  // No standard owner, a spread or a reference: a person has to choose.
  for (const source of [
    'export default { editor: { grants: {} } };\n',
    "export default { ...base, owner: { standard: 'owner' } };\n",
    "export default { owner: { standard: 'owner', grants: { ...all } } };\n",
    'export default { owner };\n',
  ])
    assert.equal(withGrants(source, { billing: ['read'] }), undefined, source);
});

/** An installed plugin package as `bitakit build` leaves it, with the files of its `template/`. */
const builtPackage = (name, { id, dependencies, operations, declares, template, files = {} }) => {
  const folder = `node_modules/${name}`;
  return {
    [`${folder}/package.json`]: {
      name,
      version: '1.0.0',
      exports: { './package.json': './package.json', './plugin': './dist/plugin.js' },
      bitakit: { plugin: './plugin', id },
      dependencies,
    },
    [`${folder}/dist/plugin.js`]: `export default () => ({ id: '${id}' });\n`,
    ...(operations ? { [`${folder}/dist/server.json`]: { version: 1, operations } } : {}),
    ...(declares
      ? {
          [`${folder}/dist/plugin.permissions.json`]: {
            version: 1,
            pluginId: id,
            declares,
            operations: [],
            unresolved: [],
          },
        }
      : {}),
    ...(template ? { [`${folder}/template/bitakit.template.json`]: template } : {}),
    ...Object.fromEntries(
      Object.entries(files).map(([file, content]) => [`${folder}/template/${file}`, content]),
    ),
  };
};
/** An app with a payment provider, the billing it brings, and an unrelated package. */
const shop = () => {
  const app = nextApp();
  app['package.json'].dependencies['@acme/pay'] = '1.0.0';
  app['package.json'].dependencies['@acme/notes'] = '1.0.0';
  return {
    ...app,
    'bitakit.config.ts': "export default { server: { publish: ['settings.*'] } };\n",
    'src/roles.ts':
      "export default { owner: { standard: 'owner' }, admin: { standard: 'admin' }, member: { standard: 'member' } };\n",
    ...builtPackage('@acme/pay', { id: 'pay', dependencies: { '@acme/billing': '1.0.0' } }),
    ...builtPackage('@acme/billing', {
      id: 'billing',
      operations: [
        { id: 'billing.checkout', exposed: true },
        { id: 'billing.sync', exposed: false },
      ],
      declares: { billing: ['manage', 'read'] },
      template: {
        name: 'Billing',
        frameworks: ['next'],
        dependencies: { '@acme/box': '^1.0.0' },
        env: { BOX_KEY: '' },
        ignore: ['.data/'],
      },
      files: {
        'src/app/api/billing/webhook/route.ts': 'export const POST = 1;\n',
        'src/server/services/box.ts': 'export default 1;\n',
      },
    }),
    ...builtPackage('@acme/notes', {
      id: 'notes',
      operations: [{ id: 'notes.list', exposed: true }],
      declares: { notes: ['read'] },
      template: { name: 'Notes' },
      files: { 'src/actions/notes.ts': 'export default 1;\n' },
    }),
  };
};

test('setting a package up writes what it and the packages it brings need, once', async (t) => {
  const root = await project(
    { ...shop(), 'src/server/services/box.ts': 'export default mine;\n' },
    t,
  );
  const first = await setUpPackages(root, ['@acme/pay']);
  assert.deepEqual(first, {
    written: [
      {
        file: 'bitakit.config.ts',
        created: false,
        note: 'the browser may call the operations of billing',
      },
      {
        file: 'src/roles.ts',
        created: false,
        note: 'only the owner manages billing, the admin reads it; change it there',
      },
      { file: 'src/app/api/billing/webhook/route.ts', created: true, note: '@acme/billing' },
      { file: 'package.json', created: false, note: '@acme/box' },
      { file: '.env.example', created: false, note: 'BOX_KEY, needed by a live server' },
      { file: '.gitignore', created: false, note: '.data/' },
    ],
    install: ['@acme/box'],
    open: [],
  });
  assert.equal(
    await read(root, 'bitakit.config.ts'),
    "export default { server: { publish: ['settings.*', 'billing.*'] } };\n",
  );
  assert.match(
    await read(root, 'src/roles.ts'),
    /admin: \{ standard: 'admin', grants: \{ billing: \['read'\] \} \}/,
  );
  assert.equal(
    await read(root, 'src/app/api/billing/webhook/route.ts'),
    'export const POST = 1;\n',
  );
  assert.equal(await read(root, 'src/server/services/box.ts'), 'export default mine;\n');
  assert.equal(JSON.parse(await read(root, 'package.json')).dependencies['@acme/box'], '^1.0.0');
  assert.equal(await read(root, '.env.example'), 'BOX_KEY=\n');
  assert.match(await read(root, '.gitignore'), /\n\.data\/\n$/);
  // Another installed package is not touched: only the named one and what it brings.
  await missing(root, 'src/actions/notes.ts');
  assert.deepEqual(await setUpPackages(root, ['@acme/pay']), {
    written: [],
    install: [],
    open: [],
  });
});

test('what cannot be written is left to the person, with the line to write', async (t) => {
  const files = shop();
  const root = await project(
    {
      ...files,
      'package.json': {
        ...files['package.json'],
        dependencies: {
          ...files['package.json'].dependencies,
          next: undefined,
          '@tanstack/react-start': '1.0.0',
        },
      },
      'bitakit.config.ts': 'const config = {};\nexport default config;\n',
      'src/roles.ts': 'export default { editor: { grants: {} } };\n',
    },
    t,
  );
  const { written, open } = await setUpPackages(root, ['@acme/billing']);
  assert.deepEqual(written, []);
  assert.deepEqual(open, [
    "bitakit.config.ts could not be edited. Let the browser call the operations: server: { publish: ['billing.*'] }",
    'Choose the permissions each role needs in src/roles.ts: billing (manage, read)',
    '@acme/billing has files for another kind of app (src/app/api/billing/webhook/route.ts, src/server/services/box.ts); its README.md says what this app needs instead',
  ]);
  await missing(root, 'src/app/api/billing/webhook/route.ts');
  // A package adds files to src/ only, and nothing is written when one of them is wrong.
  await write(root, { 'node_modules/@acme/billing/template/next.config.ts': '' });
  await assert.rejects(
    setUpPackages(root, ['@acme/notes', '@acme/billing']),
    /holds next\.config\.ts\. A package adds files to an app's src\/ folder only\./,
  );
  await missing(root, 'src/actions/notes.ts');
});

test('CLI: setup reports what it wrote, is quiet the second time and names an unknown package', async (t) => {
  const root = await project(shop(), t);
  const first = await bitakit(root, 'setup', '@acme/pay', '@acme/notes');
  assert.equal(first.code, 0, first.stderr);
  assert.match(
    first.stdout,
    /Written:\n {2}~ bitakit\.config\.ts \(the browser may call the operations of billing and notes\)\n {2}~ src\/roles\.ts \(owner and admin may use notes; only the owner manages billing, the admin reads it; change it there\)\n {2}\+ src\/app\/api\/billing\/webhook\/route\.ts \(@acme\/billing\)/,
  );
  assert.match(first.stdout, /\+ src\/actions\/notes\.ts \(@acme\/notes\)/);
  assert.match(first.stdout, /Install the packages it added:\n {2}npm install/);
  const second = await bitakit(root, 'setup', '@acme/pay', '@acme/notes');
  assert.match(second.stdout, /^\nNothing to write: the app has it all already\.\n\n$/);
  const unknown = await bitakit(root, 'setup', '@acme/nope');
  assert.equal(unknown.code, 1);
  assert.match(
    unknown.stderr,
    /"@acme\/nope" is no installed plugin package of this app\. Installed: .*@acme\/billing/,
  );
});
