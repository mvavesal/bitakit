import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { imageSize } from 'image-size';
import { planShots, shotsFileSchema } from '@bitakit/marketplace-format';
import { bitakit, link, project, write } from './helpers.mjs';
import { servePages } from './fixtures/shots/pages.mjs';
import { CheckPageSetupError, playwrightInstall } from '../src/check-page.mjs';
import {
  devServerCommand,
  formatShots,
  selectShots,
  stalePictures,
  startDevServer,
  takeShots,
} from '../src/marketplace-shots.mjs';

const devServer = fileURLToPath(new URL('./fixtures/shots/dev-server.mjs', import.meta.url));
const holder = fileURLToPath(new URL('./fixtures/shots/holder.mjs', import.meta.url));

// The repository's @playwright/test drives the browser tests, as in check-page.test.mjs. Where
// its Chromium is not installed, BITAKIT_TEST_PLAYWRIGHT may name the folder of another
// Playwright package on this computer whose browser is.
const playwright = (() => {
  const other = process.env.BITAKIT_TEST_PLAYWRIGHT;
  try {
    const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))(
      other ? path.resolve(other) : '@playwright/test',
    );
    return existsSync(chromium.executablePath())
      ? { other }
      : { missing: 'Chromium is not installed: npx playwright install chromium' };
  } catch {
    return { missing: '@playwright/test is not installed in the repository' };
  }
})();
const browserMissing = playwright.missing ?? false;
/** Makes the fixture resolve Playwright the way a project that installed it does. */
async function usePlaywright(root) {
  if (!playwright.other) return link(root, '@playwright/test', 'node_modules/@playwright/test');
  await mkdir(path.join(root, 'node_modules'), { recursive: true });
  await symlink(path.resolve(playwright.other), path.join(root, 'node_modules/playwright'), 'dir');
}
/** A Playwright whose browser is on disk but is never started: enough for what comes before. */
const playwrightStub = {
  'node_modules/playwright/package.json': { name: 'playwright', main: 'index.js' },
  'node_modules/playwright/index.js': `exports.chromium = {
  executablePath: () => process.execPath,
  launch: () => Promise.reject(new Error('browserType.launch: Executable doesn\\'t exist\\nmore')),
};
`,
};

/** A plugin package with one page: the standard reads it as a feature with pages. */
const pluginPackage = (scenes, extra = {}) => ({
  'package.json': { name: 'price-badge', version: '0.1.0', bitakit: { plugin: './plugin' } },
  'src/ui/pages/index.tsx': 'export default function Page() {\n  return null;\n}\n',
  ...(scenes ? { 'marketplace/shots.json': { scenes } } : {}),
  ...extra,
});
/** The package's playground as the generator makes it, with a stand-in for `next dev`. */
const playground = {
  'playground/package.json': {
    name: 'price-badge-playground',
    private: true,
    dependencies: { next: '16.0.0' },
  },
  // Hoisted to the workspace root, as npm installs a playground's dependencies.
  'node_modules/next/package.json': {
    name: 'next',
    version: '16.0.0',
    bin: { next: './dist/bin/next.mjs' },
  },
  'node_modules/next/dist/bin/next.mjs': `import ${JSON.stringify(pathToFileURL(devServer).href)};\n`,
};

async function serve(t) {
  const server = await servePages();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer();
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Waits until none of the processes is left, for at most two seconds. */
async function gone(pids) {
  for (let waited = 0; pids.some(alive) && waited < 2000; waited += 20) await sleep(20);
}
/** Sets environment variables for one test. */
function environment(t, variables) {
  Object.assign(process.env, variables);
  t.after(() => {
    for (const name of Object.keys(variables)) delete process.env[name];
  });
}
const pictures = (root) => readdir(path.join(root, 'marketplace/screenshots'));
const picture = (root, name) => readFile(path.join(root, 'marketplace/screenshots', name));

test('selectShots narrows what is taken and keeps the numbers and names of the whole plan', () => {
  const file = shotsFileSchema.parse({
    scenes: [
      { name: 'overview', path: '/price-badge' },
      { name: 'discount', path: '/price-badge', shots: ['laptop-dark', 'phone'] },
      { name: 'settings', path: '/settings/price-badge' },
    ],
  });
  const { shots: plan } = planShots(file, { sort: 'feature' });
  const names = (shots) => shots.map((shot) => shot.file);
  assert.deepEqual(names(plan), [
    'screenshots/01-overview-laptop.png',
    'screenshots/02-overview-laptop-dark.png',
    'screenshots/03-overview-tablet.png',
    'screenshots/04-overview-phone.png',
    'screenshots/05-discount-laptop-dark.png',
    'screenshots/06-discount-phone.png',
    'screenshots/07-settings-laptop.png',
  ]);
  assert.deepEqual(selectShots(plan), { shots: plan, problems: [] });
  assert.deepEqual(selectShots(plan, { scenes: undefined, only: undefined }), {
    shots: plan,
    problems: [],
  });
  // An option that was given without a name (an empty shell variable) is not "everything".
  assert.deepEqual(selectShots(plan, { scenes: [], only: [] }), {
    shots: [],
    problems: [
      '--scene names no scene. The scenes of marketplace/shots.json: overview, discount, settings. Leave the option out to take every scene.',
      '--only names no shot. The shots: phone, phone-dark, tablet, tablet-dark, laptop, laptop-dark, large, large-dark. Leave the option out to take every shot.',
    ],
  });
  assert.deepEqual(selectShots(plan, { scenes: ['overview'], only: [] }).shots, []);
  assert.match(selectShots(plan, { only: [] }).problems[0], /^--only names no shot\./);
  assert.deepEqual(names(selectShots(plan, { scenes: ['discount'] }).shots), [
    'screenshots/05-discount-laptop-dark.png',
    'screenshots/06-discount-phone.png',
  ]);
  assert.deepEqual(names(selectShots(plan, { only: ['phone'] }).shots), [
    'screenshots/04-overview-phone.png',
    'screenshots/06-discount-phone.png',
  ]);
  // The plan's order, whatever the order of the options.
  assert.deepEqual(
    names(selectShots(plan, { scenes: ['settings', 'overview'], only: ['laptop'] }).shots),
    ['screenshots/01-overview-laptop.png', 'screenshots/07-settings-laptop.png'],
  );

  const scene = selectShots(plan, { scenes: ['dicsount', 'overview'] });
  assert.deepEqual(scene.shots, []);
  assert.deepEqual(scene.problems, [
    'marketplace/shots.json has no scene "dicsount". Its scenes: overview, discount, settings.',
  ]);
  const shot = selectShots(plan, { only: ['mobile'] });
  assert.deepEqual(shot.shots, []);
  assert.match(shot.problems[0], /^--only does not know "mobile"\. The shots: phone, phone-dark, /);
  const nothing = selectShots(plan, { scenes: ['settings'], only: ['phone'] });
  assert.deepEqual(nothing.shots, []);
  assert.deepEqual(nothing.problems, [
    'No picture of marketplace/shots.json matches --scene settings and --only phone.',
  ]);
});

test('stalePictures lists only names this command writes itself and the plan no longer holds', () => {
  const planned = ['screenshots/01-overview-laptop.png', 'screenshots/02-overview-laptop-dark.png'];
  assert.deepEqual(
    stalePictures(
      [
        '01-overview-laptop.png',
        '02-overview-laptop-dark.png',
        '05-old-laptop.png',
        '11-old-phone-dark.png',
        // Not what this command writes, so a publisher made them: the older word for a laptop,
        // another format or none, a number without its zero, a hand-made dark picture as WebP.
        '01-overview-wide.png',
        '03-overview-phone.webp',
        '06-team-wide.jpg',
        '08-demo-phone',
        '09-source-tablet.psd',
        '4-list-phone.png',
        '05-dialog-laptop-dark.webp',
        '07-export-large.PNG',
        'cover-draft.png',
        'team photo.png',
        'notes.txt',
        '.gitkeep',
      ],
      planned,
    ),
    ['05-old-laptop.png', '11-old-phone-dark.png'],
  );
  // On a disk that ignores case these are the planned files themselves, under the spelling they
  // had before: never stale.
  assert.deepEqual(
    stalePictures(['01-overview-laptop.PNG', '02-Overview-Laptop-Dark.png'], planned),
    [],
  );
  assert.deepEqual(stalePictures([], planned), []);
});

test('formatShots lists every picture with size and weight, problems with their fix, and what comes next', () => {
  const shot = (file, more = {}) => ({
    file: `marketplace/screenshots/${file}`,
    listing: `screenshots/${file}`,
    scene: 'overview',
    size: 'laptop',
    dark: false,
    width: 2880,
    height: 1800,
    bytes: 184302,
    problems: [],
    ...more,
  });
  const ready = formatShots({
    version: 1,
    ok: true,
    sort: 'feature',
    url: 'http://localhost:41873',
    started: true,
    shots: [
      shot('01-overview-laptop.png'),
      shot('04-overview-phone.png', { size: 'phone', width: 780, height: 1688, bytes: 2306867 }),
    ],
    removed: ['marketplace/screenshots/05-old-laptop.png'],
    sheet: '.bitakit/shots-sheet.png',
    problems: [],
  });
  assert.deepEqual(ready, [
    'Pictures of the marketplace page (feature with pages) ← http://localhost:41873 (started for this run, stopped again)',
    '',
    '  ✔ marketplace/screenshots/01-overview-laptop.png  2880 × 1800  180 kB',
    '  ✔ marketplace/screenshots/04-overview-phone.png   780 × 1688  2.2 MB',
    '',
    'Removed, no longer in marketplace/shots.json:',
    '  - marketplace/screenshots/05-old-laptop.png',
    '',
    'Overview: .bitakit/shots-sheet.png (look at it: every page filled, no text cut off, no toast or badge)',
    '',
    'Next: npx bitakit marketplace check',
  ]);

  const failed = formatShots({
    version: 1,
    ok: false,
    sort: 'sign-in',
    url: 'http://localhost:3000',
    started: false,
    shots: [
      shot('01-overview-laptop.png'),
      shot('02-overview-laptop-dark.png', {
        dark: true,
        width: null,
        height: null,
        bytes: null,
        problems: ['/sign-in stayed light in dark mode.'],
      }),
    ],
    removed: [],
    sheet: null,
    problems: ['The scenes ask for 12 pictures; a page shows at most 10.'],
  });
  assert.deepEqual(failed, [
    'Pictures of the marketplace page (sign-in look) ← http://localhost:3000',
    '',
    '  ✔ marketplace/screenshots/01-overview-laptop.png       2880 × 1800  180 kB',
    '  ✖ marketplace/screenshots/02-overview-laptop-dark.png',
    '      /sign-in stayed light in dark mode.',
    '',
    'To fix:',
    '  - The scenes ask for 12 pictures; a page shows at most 10.',
    '',
    'Fix the problems above and run npx bitakit marketplace shots again; then npx bitakit marketplace check.',
  ]);

  const empty = formatShots({
    version: 1,
    ok: true,
    sort: 'headless',
    url: null,
    started: false,
    shots: [],
    removed: [],
    sheet: null,
    problems: [],
  });
  assert.deepEqual(empty, [
    'Pictures of the marketplace page (no screen of its own)',
    '',
    'marketplace/shots.json lists no scene, so there is no picture to take.',
    '',
    'Next: npx bitakit marketplace check',
  ]);
});

test("devServerCommand starts the app with its framework's own binary", async (t) => {
  const root = await realpath(
    await project(
      {
        'next-app/package.json': { name: 'next-app', dependencies: { next: '16.0.0' } },
        'next-app/node_modules/next/package.json': {
          name: 'next',
          bin: { next: './dist/bin/next' },
        },
        'vite-app/package.json': { name: 'vite-app', devDependencies: { vite: '^8.0.0' } },
        'vite-app/node_modules/vite/package.json': { name: 'vite', bin: { vite: 'bin/vite.js' } },
        // TanStack Start runs on Vite; a workspace hoists the binary to the package's root.
        'package/package.json': { name: 'package', workspaces: ['playground'] },
        'package/pnpm-lock.yaml': '',
        'package/playground/package.json': {
          name: 'playground',
          dependencies: { '@tanstack/react-start': '1.168.59' },
        },
        'package/node_modules/vite/package.json': { name: 'vite', bin: 'bin/vite.js' },
        'not-installed/package.json': { name: 'not-installed', workspaces: ['playground'] },
        'not-installed/playground/package.json': {
          name: 'playground',
          dependencies: { next: '16.0.0' },
        },
        'other/package.json': { name: 'other', dependencies: { express: '^5.0.0' } },
        'empty/readme.txt': 'no app here',
      },
      t,
    ),
  );
  assert.deepEqual(await devServerCommand(path.join(root, 'next-app'), 41873), {
    framework: 'next',
    command: process.execPath,
    args: [path.join(root, 'next-app/node_modules/next/dist/bin/next'), 'dev', '--port', '41873'],
  });
  assert.deepEqual(await devServerCommand(path.join(root, 'vite-app'), 5199), {
    framework: 'vite',
    command: process.execPath,
    args: [
      path.join(root, 'vite-app/node_modules/vite/bin/vite.js'),
      'dev',
      '--port',
      '5199',
      '--strictPort',
    ],
  });
  const hoisted = await devServerCommand(path.join(root, 'package/playground'), 5200, {
    installIn: path.join(root, 'package'),
  });
  assert.equal(hoisted.framework, 'vite');
  assert.equal(hoisted.args[0], path.join(root, 'package/node_modules/vite/bin/vite.js'));

  // What the developer fixes is named with its command; the project's package manager is used.
  const missing = path.join(root, 'not-installed');
  await assert.rejects(
    devServerCommand(path.join(missing, 'playground'), 5201, { installIn: missing }),
    (error) =>
      error.message ===
      `next is not installed for playground/. Run npm install in ${missing}, then take the pictures again.`,
  );
  await write(path.join(root, 'package'), { 'node_modules/vite/package.json': { name: 'vite' } });
  await assert.rejects(
    devServerCommand(path.join(root, 'package/playground'), 5202, {
      installIn: path.join(root, 'package'),
    }),
    /^Error: vite is not installed for playground\/\. Run pnpm install in /,
  );
  await assert.rejects(
    devServerCommand(path.join(root, 'other'), 5203),
    /^Error: This project names neither next nor vite in its package\.json, so its dev server is unknown\. Start the app yourself and pass --url <its address>\.$/,
  );
  await assert.rejects(
    devServerCommand(path.join(root, 'empty/playground'), 5204, {
      installIn: path.join(root, 'empty'),
    }),
    /^Error: There is no app to start in playground\/ \(no package\.json\)\. Start an app that shows the item and pass --url <its address>\.$/,
  );
});

test(
  'startDevServer waits until the server answers and stops its whole process group',
  { skip: process.platform === 'win32' && 'process groups are a POSIX matter' },
  async (t) => {
    const root = await project({}, t);
    const pidFile = path.join(root, 'worker.pid');
    environment(t, { SHOTS_WORKER_PID: pidFile });
    const port = await freePort();
    const address = `http://localhost:${port}/follows`;
    const server = await startDevServer({
      directory: root,
      command: process.execPath,
      args: [devServer, 'dev', '--port', String(port)],
      probe: address,
    });
    assert.equal((await fetch(address)).status, 200);
    const worker = Number(await readFile(pidFile, 'utf8'));
    assert.equal(alive(worker), true);
    await server.stop();
    // The framework's worker is gone too, and nothing answers any more.
    assert.equal(alive(worker), false);
    await assert.rejects(fetch(address));
    await server.stop();

    // A server that ends early is a problem with its last words, not a wait for the timeout.
    process.env.SHOTS_DEV_SERVER_FAILS = '1';
    t.after(() => delete process.env.SHOTS_DEV_SERVER_FAILS);
    await assert.rejects(
      startDevServer({
        directory: root,
        command: process.execPath,
        args: [devServer, 'dev', '--port', String(port)],
        probe: address,
      }),
      /^Error: The dev server stopped before it answered\. If the app runs already, pass --url <its address>\.\n {4}Another dev server is already running in this folder\.$/,
    );
    delete process.env.SHOTS_DEV_SERVER_FAILS;

    // One that never answers is stopped when its time is over.
    const silentFile = path.join(root, 'silent.pid');
    await assert.rejects(
      startDevServer({
        directory: root,
        command: process.execPath,
        args: [
          '-e',
          `require('node:fs').writeFileSync(${JSON.stringify(silentFile)}, String(process.pid)); setInterval(() => {}, 1000);`,
        ],
        probe: address,
        startMs: 800,
      }),
      /^Error: The dev server did not answer at http:\/\/localhost:\d+\/follows within 1 s\./,
    );
    assert.equal(alive(Number(await readFile(silentFile, 'utf8'))), false);
  },
);

test(
  'a signal that ends the command ends the dev server it started, also while that server is being stopped',
  { skip: process.platform === 'win32' && 'process groups are a POSIX matter' },
  async (t) => {
    const root = await project({}, t);
    const started = [];
    t.after(() => {
      for (const pid of started)
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // Gone, as it should be.
        }
    });
    /** Runs the holder (a stand-in for the command) until it has printed `word`. */
    const hold = async (name, word, { mode = [], variables = {} } = {}) => {
      const files = ['worker', 'server'].map((part) => path.join(root, `${name}-${part}.pid`));
      const child = spawn(process.execPath, [holder, String(await freePort()), ...mode], {
        cwd: root,
        env: {
          ...process.env,
          SHOTS_WORKER_PID: files[0],
          SHOTS_SERVER_PID: files[1],
          ...variables,
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      started.push(child.pid);
      let output = '';
      child.stdout.on('data', (chunk) => {
        output += chunk;
      });
      const ended = new Promise((resolve) =>
        child.once('exit', (code, signal) => resolve({ code, signal })),
      );
      while (!output.includes(`${word}\n`)) {
        assert.equal(child.exitCode ?? child.signalCode, null, `ended before "${word}"`);
        await sleep(20);
      }
      const pids = await Promise.all(
        files.map(async (file) => Number(await readFile(file, 'utf8'))),
      );
      started.push(...pids);
      return { child, ended, pids };
    };

    // A closed terminal (SIGHUP) and Ctrl-\ (SIGQUIT) do not reach the server by themselves: it
    // has a session of its own. The command ends it and exits with the shell's code.
    for (const [signal, code] of [
      ['SIGHUP', 129],
      ['SIGQUIT', 131],
    ]) {
      const { child, ended, pids } = await hold(signal, 'ready');
      assert.deepEqual(pids.map(alive), [true, true], signal);
      child.kill(signal);
      assert.deepEqual(await ended, { code, signal: null }, signal);
      await gone(pids);
      assert.deepEqual(pids.map(alive), [false, false], `${signal}: worker and server`);
    }

    // Ctrl-C while the command waits for a server that takes its time to end: the server is
    // killed all the same, not left behind by a command that has let go of it too early.
    const { child, ended, pids } = await hold('slow', 'stopping', {
      mode: ['stop'],
      variables: { SHOTS_DEV_SERVER_SLOW_END: '1' },
    });
    await sleep(300);
    assert.equal(alive(pids[1]), true, 'the server does not end when asked to');
    child.kill('SIGINT');
    assert.deepEqual(await ended, { code: 130, signal: null });
    await gone(pids);
    assert.deepEqual(pids.map(alive), [false, false], 'worker and server');
  },
);

test('takeShots reports a missing or refused scene list as problems, before any browser', async (t) => {
  const root = await project(pluginPackage(), t);
  const missing = await takeShots({ cwd: root });
  assert.deepEqual(missing, {
    version: 1,
    ok: false,
    sort: 'feature',
    url: null,
    started: false,
    shots: [],
    removed: [],
    sheet: null,
    problems: [
      'marketplace/shots.json is missing: run npx bitakit marketplace init to write the scene list.',
    ],
  });
  assert.match(
    formatShots(missing).join('\n'),
    /To fix:\n {2}- marketplace\/shots\.json is missing/,
  );

  await write(root, { 'marketplace/shots.json': '{ "scenes": [' });
  const broken = await takeShots({ cwd: root });
  assert.equal(broken.ok, false);
  assert.match(
    broken.problems[0],
    /^marketplace\/shots\.json is not valid JSON \(.+\): correct it, or delete it and run npx bitakit marketplace init\.$/,
  );

  // The schema's refusals name the place inside the file.
  await write(root, {
    'marketplace/shots.json': {
      scenes: [
        { name: 'Overview', path: 'price-badge' },
        { name: 'settings', path: '/settings/price-badge', shots: ['mobile'] },
        { name: 'settings', path: '/settings/price-badge', steps: [{ click: { name: 'Save' } }] },
      ],
      sizes: ['phone'],
    },
  });
  const refused = await takeShots({ cwd: root });
  assert.equal(refused.ok, false);
  const places = refused.problems.map((problem) => problem.slice(0, problem.indexOf(': ')));
  for (const place of [
    'marketplace/shots.json',
    'marketplace/shots.json, scenes[0].name',
    'marketplace/shots.json, scenes[0].path',
    'marketplace/shots.json, scenes[1].shots[0]',
    'marketplace/shots.json, scenes[2].steps[0].click',
  ])
    assert.ok(places.includes(place), `${place} in ${JSON.stringify(refused.problems, null, 2)}`);
  assert.ok(
    refused.problems.includes(
      'marketplace/shots.json, scenes[0].name: Use lowercase words joined by "-", such as "overview".',
    ),
  );
  // A path that would open another site: a URL parser drops the tab, and "//example.com" is left.
  await write(root, {
    'marketplace/shots.json': {
      scenes: [
        { name: 'overview', path: '/\t/example.com/price-badge' },
        { name: 'archive', path: '/price-badge\n' },
      ],
    },
  });
  assert.deepEqual((await takeShots({ cwd: root, url: 'http://127.0.0.1:9' })).problems, [
    'marketplace/shots.json, scenes[0].path: Use a path inside the app, without a tab, a line break or another control character.',
    'marketplace/shots.json, scenes[1].path: Use a path inside the app, without a tab, a line break or another control character.',
  ]);
  await write(root, {
    'marketplace/shots.json': {
      scenes: [
        { name: 'overview', path: '/price-badge' },
        { name: 'overview', path: '/price-badge/archive' },
      ],
    },
  });
  assert.deepEqual((await takeShots({ cwd: root })).problems, [
    'marketplace/shots.json, scenes[1].name: Scene "overview" is listed twice.',
  ]);

  // More pictures than a page shows: the format says so and nothing is taken.
  await write(root, {
    'marketplace/shots.json': {
      scenes: ['overview', 'list', 'editor'].map((name) => ({
        name,
        path: `/${name}`,
        shots: ['laptop', 'laptop-dark', 'tablet', 'phone'],
      })),
    },
  });
  const many = await takeShots({ cwd: root, url: 'http://127.0.0.1:9' });
  assert.equal(many.ok, false);
  assert.deepEqual(many.shots, []);
  assert.match(many.problems[0], /^The scenes ask for 12 pictures; a page shows at most 10\./);

  await write(root, {
    'marketplace/shots.json': { scenes: [{ name: 'overview', path: '/price-badge' }] },
  });
  const unknown = await takeShots({ cwd: root, scenes: ['settings'] });
  assert.deepEqual(unknown.problems, [
    'marketplace/shots.json has no scene "settings". Its scenes: overview.',
  ]);
  // An option without a name takes nothing; it is not a run of every scene.
  const unnamed = await takeShots({ cwd: root, scenes: [] });
  assert.deepEqual(
    [unnamed.ok, unnamed.shots, unnamed.problems],
    [
      false,
      [],
      [
        '--scene names no scene. The scenes of marketplace/shots.json: overview. Leave the option out to take every scene.',
      ],
    ],
  );

  // An item without a screen has nothing to take, and that is no problem.
  await write(root, { 'marketplace/shots.json': { scenes: [] } });
  const none = await takeShots({ cwd: root });
  assert.equal(none.ok, true);
  assert.deepEqual([none.shots, none.problems, none.removed], [[], [], []]);

  await assert.rejects(takeShots({ cwd: root, scale: 3 }), /--scale takes 1 or 2 \(got "3"\)/);
  await assert.rejects(
    takeShots({ cwd: root, timeout: Number.NaN }),
    /--timeout takes milliseconds, for example 60000/,
  );
  await assert.rejects(
    takeShots({ cwd: root, url: 'localhost:3000' }),
    /--url takes a full URL such as http:\/\/localhost:3000 \(got "localhost:3000"\)/,
  );
});

test('marketplace shots names the install commands and exits 2 when the project has no Playwright or no browser', async (t) => {
  const root = await project(pluginPackage([{ name: 'overview', path: '/follows' }]), t);
  await assert.rejects(
    takeShots({ cwd: root, url: 'http://127.0.0.1:9' }),
    (error) =>
      error instanceof CheckPageSetupError &&
      error.message ===
        'marketplace shots needs Playwright, and this project does not install it.' &&
      error.commands === playwrightInstall,
  );

  const json = await bitakit(root, 'marketplace', 'shots', '--url', 'http://127.0.0.1:9', '--json');
  assert.equal(json.code, 2, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout), {
    version: 1,
    ok: false,
    error: {
      message: 'marketplace shots needs Playwright, and this project does not install it.',
      commands: playwrightInstall,
    },
  });
  const text = await bitakit(root, 'marketplace', 'shots', '--url', 'http://127.0.0.1:9');
  assert.equal(text.code, 2);
  for (const command of playwrightInstall) assert.ok(text.stderr.includes(`  ${command}`), command);

  // A browser that is on disk but does not start (a missing headless shell or system library).
  await write(root, playwrightStub);
  await assert.rejects(
    takeShots({ cwd: root, url: 'http://127.0.0.1:9' }),
    (error) =>
      error instanceof CheckPageSetupError &&
      /^Chromium did not start: browserType\.launch/.test(error.message) &&
      error.commands.length === 1,
  );
});

test(
  'takeShots reports an app it cannot start as a problem and leaves no server behind',
  { skip: process.platform === 'win32' && 'process groups are a POSIX matter' },
  async (t) => {
    const scenes = [{ name: 'overview', path: '/follows', shots: ['phone'] }];
    // A package that joined without a playground.
    const bare = await project(pluginPackage(scenes, playwrightStub), t);
    const none = await takeShots({ cwd: bare });
    assert.equal(none.ok, false);
    assert.equal(none.started, false);
    assert.deepEqual(none.problems, [
      'There is no app to start in playground/ (no package.json). Start an app that shows the item and pass --url <its address>.',
    ]);

    // A playground whose dependencies were never installed.
    await write(bare, { 'playground/package.json': playground['playground/package.json'] });
    const [uninstalled] = (await takeShots({ cwd: bare })).problems;
    assert.match(
      uninstalled,
      /^next is not installed for playground\/\. Run npm install in .+, then take the pictures again\.$/,
    );

    // A dev server that ends at once (another one holds the folder): its words are the problem.
    const root = await project(pluginPackage(scenes, { ...playwrightStub, ...playground }), t);
    environment(t, { SHOTS_DEV_SERVER_FAILS: '1' });
    const lines = [];
    const failed = await takeShots({ cwd: root, log: (line) => lines.push(line) });
    assert.equal(failed.ok, false);
    assert.equal(failed.started, false);
    assert.match(lines[0], /^Starting the playground \(next dev\) at http:\/\/localhost:\d+ …$/);
    assert.match(
      failed.problems[0],
      /^The dev server stopped before it answered\.[\s\S]+Another dev server is already running in this folder\.$/,
    );

    // The browser does not start after the server did: the server is stopped all the same.
    delete process.env.SHOTS_DEV_SERVER_FAILS;
    const pidFile = path.join(root, 'worker.pid');
    environment(t, { SHOTS_WORKER_PID: pidFile });
    await assert.rejects(takeShots({ cwd: root }), /Chromium did not start/);
    assert.equal(alive(Number(await readFile(pidFile, 'utf8'))), false);
  },
);

test(
  'takeShots writes the planned pictures at the standard sizes, refuses what the standard refuses and removes stale files',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const root = await project(
      pluginPackage(
        [
          {
            name: 'overview',
            path: '/follows',
            caption: 'A price in the chosen currency',
            shots: ['laptop', 'laptop-dark', 'phone'],
            // The browser every picture is taken in: language, time zone, motion and clock.
            steps: [
              { waitFor: { text: 'language en-US', exact: true } },
              { waitFor: { text: 'zone UTC', exact: true } },
              { waitFor: { text: 'motion reduce', exact: true } },
              { waitFor: { text: 'date 2026-01-15T10:00', exact: true } },
            ],
          },
          {
            // The appearance is set where the Shell reads it, and the window is the size's.
            name: 'appearance',
            path: '/follows',
            shots: ['tablet-dark'],
            steps: [
              { waitFor: { text: 'mode dark', exact: true } },
              { waitFor: { text: 'window 820x1180', exact: true } },
            ],
          },
          { name: 'scheme', path: '/scheme', shots: ['phone-dark'] },
          { name: 'stays-light', path: '/stays-light', shots: ['laptop', 'laptop-dark'] },
          { name: 'tall', path: '/tall', shots: ['phone'], fullPage: true },
        ],
        {
          'marketplace/screenshots/01-overview-wide.png': 'an older name of the first picture',
          'marketplace/screenshots/09-old-laptop.png': 'a scene that is gone',
          'marketplace/screenshots/07-stays-light-laptop-dark.png': 'an earlier, wrong picture',
          'marketplace/screenshots/cover-draft.png': 'not a standard name',
          'marketplace/screenshots/notes.txt': 'not a picture',
        },
      ),
      t,
    );
    await usePlaywright(root);

    const lines = [];
    const result = await takeShots({
      cwd: root,
      url,
      sheet: true,
      log: (line) => lines.push(line),
    });
    assert.equal(result.version, 1);
    assert.equal(result.sort, 'feature');
    assert.equal(result.url, url);
    assert.equal(result.started, false);
    assert.deepEqual(result.problems, []);
    assert.deepEqual(
      result.shots.map((shot) => [shot.listing, shot.scene, shot.size, shot.dark]),
      [
        ['screenshots/01-overview-laptop.png', 'overview', 'laptop', false],
        ['screenshots/02-overview-laptop-dark.png', 'overview', 'laptop', true],
        ['screenshots/03-overview-phone.png', 'overview', 'phone', false],
        ['screenshots/04-appearance-tablet-dark.png', 'appearance', 'tablet', true],
        ['screenshots/05-scheme-phone-dark.png', 'scheme', 'phone', true],
        ['screenshots/06-stays-light-laptop.png', 'stays-light', 'laptop', false],
        ['screenshots/07-stays-light-laptop-dark.png', 'stays-light', 'laptop', true],
        ['screenshots/08-tall-phone.png', 'tall', 'phone', false],
      ],
    );
    const [laptop, laptopDark, phone, tablet, scheme, light, stayedLight, tall] = result.shots;

    // Scale 2 by default: the file is the window's size twice.
    assert.deepEqual([laptop.width, laptop.height], [2880, 1800]);
    assert.deepEqual([laptopDark.width, laptopDark.height], [2880, 1800]);
    assert.deepEqual([phone.width, phone.height], [780, 1688]);
    assert.deepEqual([tablet.width, tablet.height], [1640, 2360]);
    // A whole page is as wide as its window and taller.
    assert.equal(tall.width, 780);
    assert.ok(tall.height > 3000 * 2, String(tall.height));
    for (const shot of [laptop, laptopDark, phone, tablet, scheme, light, tall]) {
      assert.deepEqual(shot.problems, [], shot.file);
      assert.equal(shot.file, `marketplace/${shot.listing}`);
      const bytes = await readFile(path.join(root, shot.file));
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      assert.equal(bytes.length, shot.bytes);
      const { width, height } = imageSize(bytes);
      assert.deepEqual([width, height], [shot.width, shot.height]);
    }
    // Light and dark are different pictures of the same page.
    assert.notDeepEqual(
      await picture(root, '01-overview-laptop.png'),
      await picture(root, '02-overview-laptop-dark.png'),
    );

    // Dark is checked on the picture itself: the page that stayed light is reported and not
    // written. The earlier file of that name is not removed either, and the problem says so.
    assert.equal(result.ok, false);
    assert.deepEqual(
      [stayedLight.width, stayedLight.height, stayedLight.bytes],
      [null, null, null],
    );
    assert.equal(stayedLight.problems.length, 1);
    assert.match(
      stayedLight.problems[0],
      /^\/stays-light stayed light in dark mode \(the picture's mean luminance is (0\.9\d|1\.00) of 1; a dark picture stays below 0\.5\), so the dark picture was not saved\. .+ The earlier file of that name was kept\.$/,
    );
    assert.equal(
      String(await picture(root, '07-stays-light-laptop-dark.png')),
      'an earlier, wrong picture',
    );

    // A full run removes what this command wrote earlier and no scene produces any more; other
    // files are not its own, the older `-wide` name included.
    assert.deepEqual(result.removed, ['marketplace/screenshots/09-old-laptop.png']);
    assert.deepEqual(await pictures(root), [
      '01-overview-laptop.png',
      '01-overview-wide.png',
      '02-overview-laptop-dark.png',
      '03-overview-phone.png',
      '04-appearance-tablet-dark.png',
      '05-scheme-phone-dark.png',
      '06-stays-light-laptop.png',
      '07-stays-light-laptop-dark.png',
      '08-tall-phone.png',
      'cover-draft.png',
      'notes.txt',
    ]);

    assert.equal(result.sheet, '.bitakit/shots-sheet.png');
    const sheet = await readFile(path.join(root, '.bitakit/shots-sheet.png'));
    assert.equal(sheet.subarray(1, 4).toString(), 'PNG');
    assert.equal(imageSize(sheet).width, 1800);

    assert.match(lines[0], /^01-overview-laptop\.png {2}2880 × 1800 {2}\d+ kB$/);
    assert.match(lines[6], /^07-stays-light-laptop-dark\.png {2}✖ \/stays-light stayed light/);
    assert.equal(lines.at(-1), '.bitakit/shots-sheet.png');
    const text = formatShots(result).join('\n');
    assert.match(text, /✔ marketplace\/screenshots\/01-overview-laptop\.png +2880 × 1800/);
    assert.match(
      text,
      /✖ marketplace\/screenshots\/07-stays-light-laptop-dark\.png\n {6}\/stays-light stayed light/,
    );
    assert.match(text, /Fix the problems above and run npx bitakit marketplace shots again/);

    // Taking a part: the same names, the asked scale, and nothing else in the folder is touched.
    await write(root, { 'marketplace/screenshots/10-gone-laptop.png': 'stale, but not this run' });
    const before = await picture(root, '01-overview-laptop.png');
    const part = await takeShots({
      cwd: root,
      url,
      scenes: ['overview'],
      only: ['phone'],
      scale: 1,
    });
    assert.equal(part.ok, true);
    assert.deepEqual(
      part.shots.map((shot) => [shot.file, shot.width, shot.height]),
      [['marketplace/screenshots/03-overview-phone.png', 390, 844]],
    );
    assert.deepEqual([part.removed, part.sheet], [[], null]);
    assert.deepEqual(await picture(root, '01-overview-laptop.png'), before);
    assert.ok((await pictures(root)).includes('10-gone-laptop.png'));
    assert.equal(formatShots(part).at(-1), 'Next: npx bitakit marketplace check');

    // The command: the result as JSON, exit 1 while a picture has a problem.
    const json = await bitakit(
      root,
      'marketplace',
      'shots',
      '--url',
      url,
      '--scene',
      'stays-light',
      '--scale',
      '1',
      '--json',
    );
    assert.equal(json.code, 1, json.stderr);
    const answer = JSON.parse(json.stdout);
    assert.equal(answer.ok, false);
    assert.deepEqual(
      answer.shots.map((shot) => [shot.listing, shot.width, shot.problems.length]),
      [
        ['screenshots/06-stays-light-laptop.png', 1440, 0],
        ['screenshots/07-stays-light-laptop-dark.png', null, 1],
      ],
    );
  },
);

test(
  'takeShots runs the steps, waits until toasts have left and hides development badges',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const save = [{ click: { role: 'button', name: 'Save' } }, { waitFor: { text: 'Saved.' } }];
    const root = await project(
      pluginPackage(
        [
          { name: 'toast', path: '/toast' },
          { name: 'toast-none', path: '/toast?none' },
          { name: 'toast-kept', path: '/toast?stay', keepToasts: true },
          // The toast comes in after the text the scene waits for.
          { name: 'late-toast', path: '/late-toast', steps: save },
          { name: 'late-toast-none', path: '/late-toast?none', steps: save },
          // The page goes on rendering after the awaited text: the picture shows it finished.
          { name: 'late-render', path: '/late-render', steps: save },
          { name: 'late-render-now', path: '/late-render?now', steps: save },
          { name: 'badge', path: '/badge' },
          { name: 'badge-none', path: '/badge?none' },
          {
            name: 'steps',
            path: '/steps',
            steps: [
              { click: { role: 'button', name: 'Apply 10% discount', exact: true } },
              { waitFor: { text: 'Discounted by 10%.' } },
              { fill: { label: 'Coupon', value: 'SAVE' } },
              { press: { label: 'Coupon', key: 'Enter' } },
              { waitFor: { text: 'Coupon SAVE applied.' } },
              { press: 'Escape' },
              { waitFor: { text: 'Escape pressed.' } },
              { click: { testId: 'reset' } },
              { waitFor: { text: 'Reset done.', exact: true } },
            ],
          },
        ].map((scene) => ({ ...scene, shots: ['phone'] })),
      ),
      t,
    );
    await usePlaywright(root);
    const result = await takeShots({ cwd: root, url, scale: 1 });
    assert.deepEqual(
      result.shots.flatMap((shot) => shot.problems),
      [],
    );
    assert.equal(result.ok, true);
    const of = (scene) =>
      picture(
        root,
        result.shots
          .find((shot) => shot.scene === scene)
          .file.split('/')
          .at(-1),
      );
    // The same pixels as the page that never showed a toast, or never had a badge.
    assert.deepEqual(await of('toast'), await of('toast-none'));
    assert.notDeepEqual(await of('toast-kept'), await of('toast-none'));
    assert.deepEqual(await of('late-toast'), await of('late-toast-none'));
    assert.deepEqual(await of('late-render'), await of('late-render-now'));
    assert.deepEqual(await of('badge'), await of('badge-none'));
    // Two runs give the same pixels.
    const first = await of('steps');
    await takeShots({ cwd: root, url, scale: 1, scenes: ['steps'] });
    assert.deepEqual(await of('steps'), first);
  },
);

test(
  "time runs on the page from the standard's instant: a field that waits for a pause in typing gets it",
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const root = await project(
      pluginPackage([
        {
          name: 'search',
          path: '/debounce',
          shots: ['phone'],
          steps: [
            { fill: { label: 'Search', value: 'price' } },
            { waitFor: { text: 'Results for price', exact: true } },
          ],
        },
      ]),
      t,
    );
    await usePlaywright(root);
    // On a clock that stood still the pause never ended and the second step ran out of time.
    const result = await takeShots({ cwd: root, url, scale: 1, timeout: 5000 });
    assert.deepEqual(result.shots[0].problems, []);
    assert.equal(result.ok, true);
    assert.deepEqual(await pictures(root), ['01-search-phone.png']);
  },
);

test(
  'takeShots reports a step that cannot be done, a page that never gets ready, a toast that stays and a heavy picture',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const root = await project(
      pluginPackage(
        [
          {
            name: 'step',
            path: '/steps',
            shots: ['phone'],
            steps: [
              { click: { role: 'button', name: 'Apply 10% discount' } },
              { click: { role: 'button', name: 'No such button' } },
            ],
          },
          { name: 'never', path: '/never', shots: ['phone'] },
          { name: 'sticky', path: '/toast?stay', shots: ['phone'] },
          { name: 'noise', path: '/noise', shots: ['laptop'] },
        ],
        // One of the four has a picture from an earlier run.
        { 'marketplace/screenshots/01-step-phone.png': 'an earlier picture' },
      ),
      t,
    );
    await usePlaywright(root);
    const result = await takeShots({ cwd: root, url, scale: 1, timeout: 3000 });
    assert.equal(result.ok, false);
    const [step, never, sticky, noise] = result.shots.map((shot) => shot.problems);
    assert.equal(step.length, 1);
    assert.match(
      step[0],
      /^Step 2 of scene "step" \(click button "No such button"\) did not work: Timeout \d+ms exceeded\. The earlier file of that name was kept\.$/,
    );
    assert.deepEqual(never, [
      '/never was still starting after 3 s (<html data-bitakit-runtime="starting">). npx bitakit check-page ' +
        `${url}/never shows why.`,
    ]);
    assert.deepEqual(sticky, [
      'A toast was still showing on /toast?stay after 3 s. Close it with a step, or set "keepToasts": true on scene "sticky" in marketplace/shots.json to keep it in the picture.',
    ]);
    assert.equal(noise.length, 1);
    assert.match(
      noise[0],
      /^The picture has \d+\.\d MB; a picture holds at most 2\.0 MB, so it was not saved\. Take it again with npx bitakit marketplace shots, or show less on the page/,
    );
    // The heavy picture was measured. None of the four was written, and a picture that fails
    // removes nothing: the earlier file is there as it was.
    const heavy = result.shots[3];
    assert.deepEqual([heavy.width, heavy.height], [1440, 900]);
    assert.ok(heavy.bytes > 2 * 1024 * 1024);
    assert.deepEqual(await pictures(root), ['01-step-phone.png']);
    assert.equal(String(await picture(root, '01-step-phone.png')), 'an earlier picture');
    assert.deepEqual(result.removed, []);
  },
);

test(
  "takeShots starts the package's playground on a free port and stops it afterwards",
  { skip: browserMissing || (process.platform === 'win32' && 'process groups are a POSIX matter') },
  async (t) => {
    const root = await project(
      pluginPackage([{ name: 'overview', path: '/follows', shots: ['phone'] }], playground),
      t,
    );
    await usePlaywright(root);
    const pidFile = path.join(root, 'worker.pid');
    environment(t, { SHOTS_WORKER_PID: pidFile });
    const lines = [];
    const result = await takeShots({ cwd: root, scale: 1, log: (line) => lines.push(line) });
    assert.equal(result.ok, true, JSON.stringify(result, null, 2));
    assert.equal(result.started, true);
    assert.match(result.url, /^http:\/\/localhost:\d+$/);
    assert.equal(lines[0], `Starting the playground (next dev) at ${result.url} …`);
    assert.deepEqual(
      result.shots.map((shot) => [shot.file, shot.width, shot.height]),
      [['marketplace/screenshots/01-overview-phone.png', 390, 844]],
    );
    assert.match(
      formatShots(result)[0],
      /← http:\/\/localhost:\d+ \(started for this run, stopped again\)$/,
    );
    // Stopped: the server's worker is gone and nothing answers.
    assert.equal(alive(Number(await readFile(pidFile, 'utf8'))), false);
    await assert.rejects(fetch(`${result.url}/follows`));
  },
);

test(
  'a picture that fails writes nothing and removes nothing: the earlier file of its name stays',
  { skip: browserMissing },
  async (t) => {
    // Nothing answers here: a mistyped --url, or an app that died meanwhile.
    const url = `http://127.0.0.1:${await freePort()}`;
    const earlier = [
      '01-overview-laptop.png',
      '02-overview-laptop-dark.png',
      '03-overview-tablet.png',
      '04-overview-phone.png',
      '05-settings-laptop.png',
    ];
    const root = await project(
      pluginPackage(
        [
          { name: 'overview', path: '/follows' },
          { name: 'settings', path: '/steps' },
          { name: 'added', path: '/tall' },
        ],
        Object.fromEntries(
          [...earlier, '09-old-laptop.png'].map((name) => [
            `marketplace/screenshots/${name}`,
            `earlier ${name}`,
          ]),
        ),
      ),
      t,
    );
    await usePlaywright(root);
    const unchanged = async () => {
      for (const name of earlier)
        assert.equal(String(await picture(root, name)), `earlier ${name}`, name);
    };
    const refused =
      /^\/\w+ did not load: .+ Is the app running at http:\/\/127\.0\.0\.1:\d+\?( The earlier file of that name was kept\.)?$/;

    const part = await takeShots({ cwd: root, url, only: ['phone'], timeout: 5000 });
    assert.equal(part.ok, false);
    assert.deepEqual(
      part.shots.map((shot) => shot.listing),
      ['screenshots/04-overview-phone.png'],
    );
    assert.match(part.shots[0].problems[0], refused);
    assert.match(part.shots[0].problems[0], /The earlier file of that name was kept\.$/);
    assert.deepEqual(part.removed, []);
    assert.deepEqual(await pictures(root), [...earlier, '09-old-laptop.png']);
    await unchanged();

    // A full run: every picture fails and every earlier one is still there. `removed` names
    // only the file no scene produces any more, never a picture that could not be taken.
    const full = await takeShots({ cwd: root, url, timeout: 5000 });
    assert.equal(full.ok, false);
    assert.equal(full.shots.length, 6);
    for (const shot of full.shots) {
      assert.equal(shot.problems.length, 1, shot.file);
      assert.match(shot.problems[0], refused);
      // Only a shot that has an earlier file says that it was kept.
      assert.equal(
        shot.problems[0].endsWith(' The earlier file of that name was kept.'),
        shot.listing !== 'screenshots/06-added-laptop.png',
        shot.file,
      );
    }
    assert.deepEqual(full.removed, ['marketplace/screenshots/09-old-laptop.png']);
    assert.deepEqual(await pictures(root), earlier);
    await unchanged();
  },
);

test(
  'a full run removes only what this command wrote; --scene or --only without a name takes and removes nothing',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const others = [
      // Hand-made, with standard-looking names: a dark picture as WebP answers the page
      // check's wish for one, so it must survive `npm run shots`.
      '02-dialog-laptop-dark.webp',
      '03-team-wide.png',
      '4-list-phone.png',
      '06-source-tablet.psd',
      '07-export-large',
    ];
    const root = await project(
      pluginPackage(
        [{ name: 'overview', path: '/follows', shots: ['laptop'] }],
        Object.fromEntries(
          // The first is the planned picture under an older spelling of its extension.
          ['01-overview-laptop.PNG', ...others, '09-old-laptop.png'].map((name) => [
            `marketplace/screenshots/${name}`,
            `earlier ${name}`,
          ]),
        ),
      ),
      t,
    );
    await usePlaywright(root);
    const before = await pictures(root);

    // An empty shell variable: `--scene "$SCENE"`. Not a run of every scene.
    for (const [option, value, problem] of [
      [
        '--scene',
        '',
        /^--scene names no scene\. The scenes of marketplace\/shots\.json: overview\./,
      ],
      ['--only', ' , ', /^--only names no shot\. The shots: phone, phone-dark, /],
    ]) {
      const empty = await bitakit(
        root,
        'marketplace',
        'shots',
        '--url',
        url,
        option,
        value,
        '--json',
      );
      assert.equal(empty.code, 1, empty.stderr);
      const answer = JSON.parse(empty.stdout);
      assert.deepEqual([answer.ok, answer.shots, answer.removed], [false, [], []], option);
      assert.equal(answer.problems.length, 1, option);
      assert.match(answer.problems[0], problem);
      assert.deepEqual(await pictures(root), before, option);
    }

    const result = await takeShots({ cwd: root, url, scale: 1 });
    assert.equal(result.ok, true, JSON.stringify(result, null, 2));
    assert.deepEqual(result.removed, ['marketplace/screenshots/09-old-laptop.png']);
    // The picture is there under its name, whatever the disk makes of letter case: it was not
    // removed as "stale" right after it was written.
    assert.equal((await picture(root, '01-overview-laptop.png')).subarray(1, 4).toString(), 'PNG');
    const after = await pictures(root);
    for (const name of others) {
      assert.ok(after.includes(name), name);
      assert.equal(String(await picture(root, name)), `earlier ${name}`, name);
    }
    assert.equal(after.includes('09-old-laptop.png'), false);
    assert.ok(after.some((name) => name.toLowerCase() === '01-overview-laptop.png'));
  },
);

test(
  'dark is judged by the picture: a dark wrapper over an unpainted body passes, a white panel under html.dark does not',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const root = await project(
      pluginPackage(
        ['dark-wrapper', 'light-panel'].map((name) => ({
          name,
          path: `/${name}`,
          shots: ['phone-dark'],
        })),
      ),
      t,
    );
    await usePlaywright(root);
    const result = await takeShots({ cwd: root, url, scale: 1 });
    const [wrapper, panel] = result.shots;
    assert.deepEqual(wrapper.problems, []);
    assert.deepEqual([wrapper.width, wrapper.height], [390, 844]);
    assert.equal(panel.problems.length, 1);
    assert.match(
      panel.problems[0],
      /^\/light-panel stayed light in dark mode \(the picture's mean luminance is 0\.9\d of 1; a dark picture stays below 0\.5\), so the dark picture was not saved\. The browser asked for dark \(prefers-color-scheme\) and the Shell's appearance was set to dark; make the page follow one of them\.$/,
    );
    assert.deepEqual(await pictures(root), ['01-dark-wrapper-phone-dark.png']);
  },
);

test(
  'a page that ends on another site or answers with an error status is no picture, unless error pages are the item',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    // Another site: it answers every page of the fixture, ready, on an origin of its own.
    const other = await serve(t);
    const scenes = [
      // The app redirects away, as to a hosted sign-in.
      { name: 'redirect', path: `/go?to=${other}/follows` },
      // A step follows a link out of the app.
      {
        name: 'leave',
        path: `/leave?to=${other}/follows`,
        steps: [{ click: { role: 'link', name: 'Leave' } }, { waitFor: { text: 'Overview' } }],
      },
      // A redirect inside the app is a page of the app.
      { name: 'inside', path: `/go?to=/follows` },
      // A mistyped path: the app answers 404 with its own page, ready like any other.
      { name: 'typo', path: '/typo-of-the-page' },
    ].map((scene) => ({ ...scene, shots: ['phone'] }));
    const root = await project(pluginPackage(scenes), t);
    await usePlaywright(root);
    const result = await takeShots({ cwd: root, url, scale: 1 });
    assert.equal(result.sort, 'feature');
    assert.equal(result.ok, false);
    assert.deepEqual(
      result.shots.map((shot) => [shot.scene, shot.problems]),
      [
        [
          'redirect',
          [
            `/go?to=${other}/follows ended on another site (${other}), so no picture was taken. A scene shows a page of the app at ${url}.`,
          ],
        ],
        [
          'leave',
          [
            `/leave?to=${other}/follows ended on another site (${other}), so no picture was taken. A scene shows a page of the app at ${url}.`,
          ],
        ],
        ['inside', []],
        [
          'typo',
          [
            '/typo-of-the-page answered with status 404, so no picture was taken. Correct "path" of scene "typo" in marketplace/shots.json, or the page itself when the address is right.',
          ],
        ],
      ],
    );
    assert.deepEqual(await pictures(root), ['03-inside-phone.png']);

    // Error pages as an item: the not-found screen is the picture.
    const screens = await project(
      pluginPackage([{ name: 'not-found', path: '/no-such-page', shots: ['phone'] }], {
        'src/ui/slots/screen.not-found.tsx': 'export default () => null;\n',
      }),
      t,
    );
    await usePlaywright(screens);
    const shown = await takeShots({ cwd: screens, url, scale: 1 });
    assert.equal(shown.sort, 'error-pages');
    assert.equal(shown.ok, true, JSON.stringify(shown.shots, null, 2));
    assert.deepEqual(await pictures(screens), ['01-not-found-phone.png']);
  },
);

test(
  'nothing is written or removed through a symbolic link in the pictures folder',
  { skip: browserMissing },
  async (t) => {
    const url = await serve(t);
    const scenes = [
      { name: 'overview', path: '/follows', shots: ['phone'] },
      { name: 'steps', path: '/steps', shots: ['phone'] },
    ];
    // A picture's name that is a link to a file elsewhere in the project.
    const root = await project(
      pluginPackage(scenes, {
        'notes.txt': 'not a picture',
        'marketplace/screenshots/.gitkeep': '',
      }),
      t,
    );
    await usePlaywright(root);
    await symlink(
      path.join('..', '..', 'notes.txt'),
      path.join(root, 'marketplace/screenshots/01-overview-phone.png'),
    );
    const result = await takeShots({ cwd: root, url, scale: 1 });
    assert.equal(result.ok, false);
    assert.deepEqual(
      result.shots.map((shot) => shot.problems),
      [
        [
          'marketplace/screenshots/01-overview-phone.png is a symbolic link, so no picture was written through it. Remove the link and take the picture again.',
        ],
        [],
      ],
    );
    assert.equal(await readFile(path.join(root, 'notes.txt'), 'utf8'), 'not a picture');
    assert.deepEqual(await pictures(root), [
      '.gitkeep',
      '01-overview-phone.png',
      '02-steps-phone.png',
    ]);

    // The pictures folder itself is a link to a folder elsewhere: nothing is taken, and the
    // files there are neither replaced nor removed as stale.
    const linked = await project(
      pluginPackage(scenes, {
        'docs/images/01-overview-phone.png': 'a picture of the docs',
        'docs/images/03-settings-large.png': 'another picture of the docs',
      }),
      t,
    );
    await usePlaywright(linked);
    await symlink(
      path.join('..', 'docs', 'images'),
      path.join(linked, 'marketplace/screenshots'),
      'dir',
    );
    const refused = await takeShots({ cwd: linked, url, scale: 1 });
    assert.deepEqual(
      [refused.ok, refused.shots, refused.removed, refused.problems],
      [
        false,
        [],
        [],
        [
          'marketplace/screenshots is a symbolic link, so no picture was written or removed through it. Make it a folder of the project.',
        ],
      ],
    );
    assert.deepEqual(await readdir(path.join(linked, 'docs/images')), [
      '01-overview-phone.png',
      '03-settings-large.png',
    ]);
    assert.equal(
      await readFile(path.join(linked, 'docs/images/01-overview-phone.png'), 'utf8'),
      'a picture of the docs',
    );
  },
);
