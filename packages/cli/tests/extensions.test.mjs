import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { bitakit, project, link, write } from './helpers.mjs';

const provider = {
  'node_modules/tomorrow/package.json': {
    name: 'tomorrow',
    version: '1.0.0',
    type: 'module',
    exports: {
      './package.json': './package.json',
      './discovery': './discover.js',
      '.': './index.js',
    },
    bitakit: { discovery: './discovery' },
  },
  'node_modules/tomorrow/discover.js': `export default () => [
    {name:'music.scores', directory:'scores', from:'tomorrow',normalize:'read',
      scaffold:{command:'score',plugin:'music',description:'Compose music',companions:['music.audio'],
        source:({plugin,name})=>'export default "'+plugin+'.'+name+'";'}},
    {name:'music.audio',directory:'audio',runtime:'server',from:'tomorrow',normalize:'read',
      scaffold:{description:'Convert music',source:({name})=>'export default "'+name+'";'}},
    {name:'music.theme',directory:'music-themes',from:'tomorrow',normalize:'read',
      scaffold:{command:'theme',description:'A musical theme',source:()=> 'export default 1;'}},
    ];`,
  'node_modules/tomorrow/index.js': 'export const read = files => files.map(file => file.value);',
};
const read = (root, file) => readFile(path.join(root, file), 'utf8');

test('an installed provider owns a new template with a companion, preview and portable inventory', async (t) => {
  const root = await project(
    { ...provider, 'package.json': { name: 'composer', dependencies: { tomorrow: '1.0.0' } } },
    t,
  );
  const result = await bitakit(root, 'add', '--list', '--json');
  assert.equal(result.code, 0, result.stderr);
  const list = JSON.parse(result.stdout);
  assert.match(list.extensions[0].example, /add score <plugin>\/<name>/);
  assert.match(list.extensions[2].example, /add extension music.theme/);
  assert.doesNotMatch(result.stdout, /export default/);
  const preview = await bitakit(root, 'add', 'score', 'band/song', '--dry-run', '--json');
  assert.equal(preview.code, 0, preview.stderr);
  assert.equal(JSON.parse(preview.stdout).dryRun, true);
  await assert.rejects(access(path.join(root, 'src/plugins/band')));
  const made = await bitakit(root, 'add', 'score', 'band/song');
  assert.equal(made.code, 0, made.stderr);
  assert.match(await read(root, 'src/plugins/band/contributions/scores/song.ts'), /band.song/);
  assert.match(await read(root, 'src/plugins/band/server/contributions/audio/song.ts'), /song/);
  assert.doesNotMatch(
    await read(root, 'src/plugins/band/AGENTS.md'),
    /undefined|starter provides a page/,
  );
  assert.equal((await bitakit(root, 'add', 'extension', 'music.theme', 'band/tune')).code, 0);
  assert.equal((await bitakit(root, 'add', 'score', 'band/../bad')).code, 1);
  await write(root, {
    'src/plugins/band/server/contributions/audio/taken.ts': 'export default 1;',
  });
  assert.equal((await bitakit(root, 'add', 'score', 'band/taken')).code, 1);
  await assert.rejects(access(path.join(root, 'src/plugins/band/contributions/scores/taken.ts')));
  const inventory = JSON.parse((await bitakit(root, 'add', '--list', '--json')).stdout);
  assert.equal(inventory.extensions[0].files[0].plugin, 'band');
  await write(root, { 'bitakit.config.ts': 'export default { packages: {tomorrow:false} };' });
  assert.equal(
    JSON.parse((await bitakit(root, 'add', '--list', '--json')).stdout).extensions.length,
    0,
  );
});

test('a provider recipe wires the package dependency and server export, then exercises the packed consumer', async (t) => {
  const root = await project(
    {
      ...provider,
      'package.json': {
        name: 'band',
        version: '1.0.0',
        type: 'module',
        bitakit: { id: 'band', plugin: './plugin' },
        exports: { './plugin': './dist/plugin.js', './package.json': './package.json' },
        files: ['dist'],
        peerDependencies: { tomorrow: '*' },
      },
      'tsconfig.json': {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          rootDir: 'src',
          outDir: 'dist',
          declaration: true,
          skipLibCheck: true,
        },
        include: ['src', '.bitakit/plugin.d.ts'],
      },
      'src/README.md': 'Test package',
    },
    t,
  );
  await link(root, 'typescript', 'node_modules/typescript');
  await link(root, '@bitakit/core', 'packages/core');
  const made = await bitakit(root, 'add', 'score', 'song', '--json');
  assert.equal(made.code, 0, made.stdout + made.stderr);
  const pkg = JSON.parse(await read(root, 'package.json'));
  assert.deepEqual(pkg.bitakit.dependencies, ['music']);
  assert.equal(pkg.bitakit.server, './server');
  const checked = await bitakit(root, 'test', '--json');
  assert.equal(checked.code, 0, checked.stderr + checked.stdout);
  assert.equal(JSON.parse(checked.stdout).checks[1].extensions.length, 2);
  await write(root, { 'node_modules/tomorrow/index.js': 'export const read = () => [];' });
  const incomplete = await bitakit(root, 'test', '--json');
  assert.equal(incomplete.code, 1);
  assert.match(JSON.parse(incomplete.stdout).checks[1].error, /No music.scores registered/);
});
