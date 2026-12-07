import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { imageSize } from 'image-size';
import { detect } from 'package-manager-detector';
import {
  findingCatalog,
  parsePictureName,
  pictureClock,
  pictureLimits,
  pictureSets,
  pictureShape,
  planShots,
  shotIds,
  shotsFileSchema,
} from '@bitakit/marketplace-format';
import {
  browserInstall,
  CheckPageSetupError,
  loadChromium,
  playwrightInstall,
} from './check-page.mjs';
import { projectSort } from './plugin-provides.mjs';
import { findProject } from './project.mjs';
import { marketplaceFolder, shotsFile as scenesFile } from './publish-listing.mjs';

// `bitakit marketplace shots`: the pictures of an item's marketplace page, taken the way the page
// standard of `@bitakit/marketplace-format` says, so two runs give the same pixels and every item
// looks alike. The scene list (`marketplace/shots.json`), the sizes, the file names and the
// limits all come from that package; this file only drives the browser and the dev server.

const shotsFile = `${marketplaceFolder}/${scenesFile}`;
const picturesFolder = `${marketplaceFolder}/screenshots`;
/** The overview picture of `--sheet`, in the project's folder for generated files. */
const sheetFile = '.bitakit/shots-sheet.png';
const initCommand = 'npx bitakit marketplace init';
const shotsCommand = 'npx bitakit marketplace shots';
const checkCommand = 'npx bitakit marketplace check';

/** Set by `@bitakit/ui`'s provider on `<html>`: `starting`, `ready`, `failed`. */
const runtimeAttribute = 'data-bitakit-runtime';
/**
 * Where BitaKit's browser settings storage keeps the appearance (`shell.mode`, a device setting,
 * as JSON). Set before any page script runs, so the Shell shows the scheme of the picture and
 * not the one it would choose itself.
 */
const appearanceKey = 'bitakit.settings.device/shell.mode';
/** What does not belong in a picture: the frameworks' development badges and their Devtools. */
const developmentOverlays = [
  'nextjs-portal',
  '.TanStackRouterDevtools',
  '.tsqd-parent-container',
  '[data-testid="tanstack_devtools"]',
];
/** One toast on the page: HeroUI's (the Shell's notifications) and Sonner's. */
const toastSelector = '[data-slot="toast"], [data-sonner-toast]';
/** Injected into every page: no development badge, no text cursor, no scrollbars. */
const pictureStyles = `${developmentOverlays.join(', ')} { display: none !important; }
* { caret-color: transparent !important; scrollbar-width: none !important; }
::-webkit-scrollbar { display: none !important; }`;
const styleMarker = 'data-bitakit-shots';

/** A page that keeps a request open (a stream) is photographed after this long anyway. */
const quietNetworkMs = 10_000;
/** The page counts as settled when nothing in its document changed for this long. */
const settledMs = 250;
/** A page that never stops changing is photographed after this long anyway. */
const settleLimitMs = 3_000;
/** How long a dev server may take until it answers its first request. */
const serverStartMs = 120_000;
/** How long a dev server gets to end by itself before it is killed. */
const stopGraceMs = 5_000;
const sheetWidth = 1_800;
const sheetPictureHeight = 520;

/** Something the developer fixes; it becomes a line of the result's `problems`, never a crash. */
class ShotsProblem extends Error {}

const posix = (file) => file.split(path.sep).join('/');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms) => `${Math.round(ms / 1000)} s`;
const firstLine = (error) =>
  String(error?.message ?? error)
    .split('\n')[0]
    .replace(/^(page|locator|keyboard|browserContext)\.[a-zA-Z]+: /, '');
const weight = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} kB`;

/**
 * The scene list of a project (`marketplace/shots.json`) as the format's schema reads it, or the
 * problems that keep it from being read: the file is missing, is not JSON, or the schema refuses
 * a field (named by its path inside the file).
 */
async function readScenes(root) {
  const text = await readFile(path.join(root, shotsFile), 'utf8').catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  if (text === undefined)
    return {
      problems: [`${shotsFile} is missing: run ${initCommand} to write the scene list.`],
    };
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      problems: [
        `${shotsFile} is not valid JSON (${error.message}): correct it, or delete it and run ${initCommand}.`,
      ],
    };
  }
  const parsed = shotsFileSchema.safeParse(value);
  if (parsed.success) return { file: parsed.data, problems: [] };
  const where = (issue) =>
    issue.path.reduce(
      (text, part) =>
        typeof part === 'number' ? `${text}[${part}]` : text ? `${text}.${part}` : String(part),
      '',
    );
  return {
    problems: parsed.error.issues.map(
      (issue) => `${shotsFile}${issue.path.length ? `, ${where(issue)}` : ''}: ${issue.message}`,
    ),
  };
}

/**
 * The shots of a plan that one run takes: `scenes` (scene names) and `only` (shot ids such as
 * `phone` or `laptop-dark`) narrow what is taken and nothing else. Numbers and file names stay
 * the plan's, so taking a part later keeps every other picture's name. A name that the scene
 * list or the standard does not know, or a choice that leaves nothing, is a problem.
 */
export function selectShots(plan, { scenes, only } = {}) {
  const problems = [];
  const known = [...new Set(plan.map((shot) => shot.scene))];
  const unknownScenes = (scenes ?? []).filter((name) => !known.includes(name));
  if (unknownScenes.length)
    problems.push(
      `${shotsFile} has no scene ${unknownScenes.map((name) => `"${name}"`).join(', ')}. Its scenes: ${known.join(', ') || 'none'}.`,
    );
  const unknownShots = (only ?? []).filter((id) => !shotIds.includes(id));
  if (unknownShots.length)
    problems.push(
      `--only does not know ${unknownShots.map((id) => `"${id}"`).join(', ')}. The shots: ${shotIds.join(', ')}.`,
    );
  if (problems.length) return { shots: [], problems };
  const shots = plan.filter(
    (shot) =>
      (!scenes?.length || scenes.includes(shot.scene)) && (!only?.length || only.includes(shot.id)),
  );
  if (!shots.length && plan.length && (scenes?.length || only?.length))
    problems.push(
      `No picture of ${shotsFile} matches ${[scenes?.length ? `--scene ${scenes.join(',')}` : '', only?.length ? `--only ${only.join(',')}` : ''].filter(Boolean).join(' and ')}.`,
    );
  return { shots, problems };
}

/**
 * The files of a pictures folder that a full run removes: names that follow the standard naming
 * (`parsePictureName`) and are not among the plan's files. Any other name is not this command's
 * and is never listed.
 */
export function stalePictures(names, planned) {
  const kept = new Set(planned.map((file) => file.slice(file.lastIndexOf('/') + 1)));
  return names.filter((name) => parsePictureName(name) && !kept.has(name)).sort();
}

/**
 * How the dev server of an app folder is started on a port: the framework is read from the
 * folder's `package.json` (`next`, or Vite for TanStack Start and other Vite apps) and its own
 * binary runs with this Node, so no global tool and no download is involved. Throws a problem
 * that names the install command when the framework is not installed, and one that names
 * `--url` when the folder is no app this command can start.
 */
export async function devServerCommand(directory, port, { installIn = directory } = {}) {
  const shown = posix(path.relative(installIn, directory)) || '.';
  const manifest = await readFile(path.join(directory, 'package.json'), 'utf8').then(
    JSON.parse,
    (error) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
      throw error;
    },
  );
  if (!manifest)
    throw new ShotsProblem(
      `There is no app to start in ${shown}/ (no package.json). Start an app that shows the item and pass --url <its address>.`,
    );
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
  const framework = dependencies.next
    ? 'next'
    : dependencies.vite || dependencies['@tanstack/react-start']
      ? 'vite'
      : undefined;
  if (!framework)
    throw new ShotsProblem(
      `${shown === '.' ? 'This project' : `${shown}/`} names neither next nor vite in its package.json, so its dev server is unknown. Start the app yourself and pass --url <its address>.`,
    );
  const require = createRequire(path.join(directory, 'package.json'));
  let bin;
  try {
    const file = require.resolve(`${framework}/package.json`);
    const { bin: declared } = JSON.parse(await readFile(file, 'utf8'));
    const entry = typeof declared === 'string' ? declared : declared?.[framework];
    if (entry) bin = path.resolve(path.dirname(file), entry);
  } catch (error) {
    if (
      ![
        'MODULE_NOT_FOUND',
        'ERR_MODULE_NOT_FOUND',
        'ERR_PACKAGE_PATH_NOT_EXPORTED',
        'ENOENT',
      ].includes(error.code)
    )
      throw error;
  }
  if (!bin) {
    const manager = await detect({ cwd: installIn }).catch(() => null);
    throw new ShotsProblem(
      `${framework} is not installed${shown === '.' ? '' : ` for ${shown}/`}. Run ${manager?.name ?? 'npm'} install in ${installIn}, then take the pictures again.`,
    );
  }
  return {
    framework,
    command: process.execPath,
    args:
      framework === 'next'
        ? [bin, 'dev', '--port', String(port)]
        : [bin, 'dev', '--port', String(port), '--strictPort'],
  };
}

/** A TCP port nothing listens on right now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Starts a dev server (`command` with `args` in `directory`) in a process group of its own and
 * resolves when `probe` (a URL of it) answers with any HTTP status. The returned `stop()` ends
 * the whole group, also the framework's worker processes, and waits until it is gone; the group
 * is also ended when this process exits or is interrupted meanwhile. Throws a problem with the
 * server's last output when it ends early or does not answer within `startMs`.
 */
export async function startDevServer({ directory, command, args, probe, startMs = serverStartMs }) {
  const windows = process.platform === 'win32';
  let output = '';
  let ended = false;
  const child = spawn(command, args, {
    cwd: directory,
    // A group of its own, so the framework's worker processes end with it.
    detached: !windows,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const exit = new Promise((resolve) => {
    child.once('error', (error) => {
      ended = true;
      output += `\n${error.message}`;
      resolve();
    });
    child.once('exit', () => {
      ended = true;
      resolve();
    });
  });
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      output = (output + chunk).slice(-4000);
    });
  const signal = (name) => {
    if (child.pid === undefined) return;
    try {
      if (windows)
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      else process.kill(-child.pid, name);
    } catch {
      // The group is gone already.
    }
  };
  const groupAlive = () => {
    if (windows || child.pid === undefined) return !ended;
    try {
      process.kill(-child.pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const onExit = () => signal('SIGKILL');
  const onInterrupt = (name) => {
    signal('SIGKILL');
    process.exit(name === 'SIGINT' ? 130 : 143);
  };
  process.once('exit', onExit);
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);
  let stopped;
  const stop = () =>
    (stopped ??= (async () => {
      process.off('exit', onExit);
      process.off('SIGINT', onInterrupt);
      process.off('SIGTERM', onInterrupt);
      const deadline = Date.now() + stopGraceMs;
      if (groupAlive()) signal('SIGTERM');
      while (groupAlive() && Date.now() < deadline) await sleep(50);
      if (groupAlive()) signal('SIGKILL');
      await exit;
    })());
  const lastOutput = () => {
    const lines = output
      .split('\n')
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .slice(-8);
    return lines.length ? `\n${lines.map((line) => `    ${line}`).join('\n')}` : '';
  };
  const deadline = Date.now() + startMs;
  for (;;) {
    if (ended) {
      await stop();
      throw new ShotsProblem(
        `The dev server stopped before it answered. If the app runs already, pass --url <its address>.${lastOutput()}`,
      );
    }
    const answered = await Promise.race([
      fetch(probe, {
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
      }).then(
        (response) => {
          void response.body?.cancel().catch(() => {});
          return true;
        },
        () => false,
      ),
      exit.then(() => false),
    ]);
    if (answered) return { stop };
    if (Date.now() >= deadline) {
      await stop();
      throw new ShotsProblem(
        `The dev server did not answer at ${probe} within ${seconds(startMs)}.${lastOutput()}`,
      );
    }
    await sleep(250);
  }
}

/** A step's target as a Playwright locator: by role and name, text, label or test id. */
function locate(page, target) {
  const exact = target.exact === undefined ? {} : { exact: target.exact };
  if (target.role !== undefined)
    return page.getByRole(target.role, {
      ...(target.name === undefined ? {} : { name: target.name }),
      ...exact,
    });
  if (target.text !== undefined) return page.getByText(target.text, exact);
  if (target.label !== undefined) return page.getByLabel(target.label, exact);
  return page.getByTestId(target.testId);
}

/** A step in a few words, for a problem's sentence. */
function describeStep(step) {
  const [[word, value]] = Object.entries(step);
  if (typeof value === 'string') return `${word} "${value}"`;
  const target =
    value.role !== undefined
      ? `${value.role}${value.name === undefined ? '' : ` "${value.name}"`}`
      : value.text !== undefined
        ? `text "${value.text}"`
        : value.label !== undefined
          ? `label "${value.label}"`
          : `test id "${value.testId}"`;
  return `${word} ${target}${value.key === undefined ? '' : ` with "${value.key}"`}`;
}

async function runStep(page, step, timeout) {
  if ('click' in step) return locate(page, step.click).click({ timeout });
  if ('fill' in step) return locate(page, step.fill).fill(step.fill.value, { timeout });
  if ('waitFor' in step) return locate(page, step.waitFor).waitFor({ state: 'visible', timeout });
  if (typeof step.press === 'string') return page.keyboard.press(step.press);
  return locate(page, step.press).press(step.press.key, { timeout });
}

/** Waits until the BitaKit runtime of the page is ready; a problem otherwise. */
async function waitForRuntime(page, shot, timeout, budget) {
  const state = await page
    .waitForFunction(
      (name) => {
        const value = document.documentElement?.getAttribute(name);
        return value === 'ready' || value === 'failed' ? value : false;
      },
      runtimeAttribute,
      { timeout },
    )
    .then(
      (handle) => handle.jsonValue(),
      () => null,
    );
  if (state === 'ready') return;
  if (state === 'failed')
    throw new ShotsProblem(
      `The app failed to start on ${shot.path}. npx bitakit check-page ${new URL(page.url()).href} shows why.`,
    );
  const current = await page
    .evaluate((name) => document.documentElement?.getAttribute(name) ?? null, runtimeAttribute)
    .catch(() => null);
  throw new ShotsProblem(
    current
      ? `${shot.path} was still ${current} after ${seconds(budget)} (<html ${runtimeAttribute}="${current}">). npx bitakit check-page ${new URL(page.url()).href} shows why.`
      : `${shot.path} did not become ready within ${seconds(budget)}: the page has no <html ${runtimeAttribute}>, so no BitaKit provider renders it.`,
  );
}

/**
 * Resolves when nothing in the document changed for `settledMs` (a late render, a toast that
 * comes in after its Action), or after `limit`. Survives a navigation a step started.
 */
async function settle(page, limit) {
  const wait = () =>
    page.evaluate(
      ({ quiet, limit }) =>
        new Promise((resolve) => {
          const done = () => {
            observer.disconnect();
            clearTimeout(timer);
            clearTimeout(end);
            resolve();
          };
          let timer = setTimeout(done, quiet);
          const end = setTimeout(done, limit);
          const observer = new MutationObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(done, quiet);
          });
          observer.observe(document, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true,
          });
        }),
      { quiet: settledMs, limit },
    );
  try {
    await wait();
  } catch {
    // The document was replaced meanwhile: wait for the new one once.
    await page.waitForLoadState('load', { timeout: limit }).catch(() => {});
    await wait().catch(() => {});
  }
}

/** Adds the picture styles to the document once; a document a step loaded gets them again. */
const applyPictureStyles = (page) =>
  page.evaluate(
    ({ css, marker }) => {
      if (document.querySelector(`style[${marker}]`)) return;
      const style = document.createElement('style');
      style.setAttribute(marker, '');
      style.textContent = css;
      document.head.append(style);
    },
    { css: pictureStyles, marker: styleMarker },
  );

/**
 * Runs in the page: whether it shows itself dark. The page's own background decides (body, then
 * html; any CSS colour is read as sRGB by painting it): dark when white text reads better on it
 * than black text (WCAG contrast). Where neither paints a colour, the browser's canvas shows,
 * which follows the root's colour scheme; a `dark` class on `<html>` also counts there, since a
 * wrapper then paints the page.
 */
function readAppearance() {
  const root = document.documentElement;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const unknown = '#010203';
  const rgba = (colour) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = unknown;
    context.fillStyle = colour;
    if (context.fillStyle === unknown) return undefined;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data];
  };
  let colour = [document.body, root]
    .filter(Boolean)
    .map((element) => rgba(getComputedStyle(element).backgroundColor))
    .find((value) => value && value[3] >= 128);
  const painted = Boolean(colour);
  if (!colour) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;width:0;height:0;background-color:Canvas';
    root.append(probe);
    colour = rgba(getComputedStyle(probe).backgroundColor) ?? [255, 255, 255, 255];
    probe.remove();
  }
  const [red, green, blue] = colour;
  const linear = (value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  const darkColour = 1.05 / (luminance + 0.05) > (luminance + 0.05) / 0.05;
  return {
    dark: darkColour || (!painted && root.classList.contains('dark')),
    background: `rgb(${red}, ${green}, ${blue})`,
  };
}

/**
 * Takes one picture the standard way and returns its PNG bytes; nothing is written here. A new
 * browser context per picture: the size's window and device scale, light or dark, `en-US`, UTC,
 * reduced motion and a fixed clock. Throws a problem when the page does not get ready, a step
 * cannot be done, a toast stays, or a dark picture's page stayed light.
 */
async function takeShot(browser, shot, { origin, timeout }) {
  const deadline = Date.now() + timeout;
  // Playwright treats a timeout of 0 as "no timeout"; an exhausted budget must still end.
  const remaining = () => Math.max(1, deadline - Date.now());
  const scheme = shot.dark ? 'dark' : 'light';
  const context = await browser.newContext({
    viewport: shot.viewport,
    deviceScaleFactor: shot.scale,
    colorScheme: scheme,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  });
  try {
    await context.addInitScript(
      ({ key, value }) => {
        try {
          localStorage.setItem(key, value);
        } catch {
          // A page without storage (an opaque origin) follows the browser's scheme.
        }
      },
      { key: appearanceKey, value: JSON.stringify(scheme) },
    );
    const page = await context.newPage();
    // Older Playwright versions have no clock; the picture is taken with the real time then.
    if (typeof page.clock?.setFixedTime === 'function')
      await page.clock.setFixedTime(new Date(pictureClock));
    const address = new URL(shot.path, origin).href;
    try {
      await page.goto(address, { waitUntil: 'load', timeout: remaining() });
    } catch (error) {
      throw new ShotsProblem(
        `${shot.path} did not load: ${firstLine(error)}${/ERR_CONNECTION_REFUSED/.test(error.message) ? `. Is the app running at ${origin}?` : ''}`,
      );
    }
    await waitForRuntime(page, shot, remaining(), timeout);
    await page
      .waitForLoadState('networkidle', { timeout: Math.min(quietNetworkMs, remaining()) })
      .catch(() => {});
    await applyPictureStyles(page);
    for (const [index, step] of shot.steps.entries()) {
      try {
        await runStep(page, step, remaining());
      } catch (error) {
        throw new ShotsProblem(
          `Step ${index + 1} of scene "${shot.scene}" (${describeStep(step)}) did not work: ${firstLine(error)}`,
        );
      }
    }
    if (shot.steps.length) {
      // No element stays hovered, and a toast under the pointer would never leave.
      await page.mouse.move(0, 0);
      await page.waitForLoadState('load', { timeout: remaining() }).catch(() => {});
      await waitForRuntime(page, shot, remaining(), timeout);
    }
    await settle(page, Math.min(settleLimitMs, remaining()));
    if (!shot.keepToasts) {
      const gone = await page
        .waitForFunction((selector) => !document.querySelector(selector), toastSelector, {
          timeout: remaining(),
        })
        .then(
          () => true,
          () => false,
        );
      if (!gone)
        throw new ShotsProblem(
          `A toast was still showing on ${shot.path} after ${seconds(timeout)}. Close it with a step, or set "keepToasts": true on scene "${shot.scene}" in ${shotsFile} to keep it in the picture.`,
        );
    }
    await applyPictureStyles(page);
    // Loaded fonts; a font that never arrives does not hold the picture longer than its budget.
    await page.evaluate(
      (limit) =>
        Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, limit)),
        ]).then(() => undefined),
      remaining(),
    );
    // Let the page paint what the waits above unlocked.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    if (shot.dark) {
      const appearance = await page.evaluate(readAppearance);
      if (!appearance.dark)
        throw new ShotsProblem(
          `${shot.path} stayed light in dark mode (its background is ${appearance.background}), so the dark picture was not saved. The browser asked for dark (prefers-color-scheme) and the Shell's appearance was set to dark; make the page follow one of them.`,
        );
    }
    return await page.screenshot({
      type: 'png',
      fullPage: shot.fullPage,
      // Finite animations jump to their end, endless ones to their start; no text cursor.
      animations: 'disabled',
      caret: 'hide',
      scale: 'device',
      timeout: remaining(),
    });
  } catch (error) {
    if (error instanceof ShotsProblem) throw error;
    throw new ShotsProblem(`${shot.path} could not be photographed: ${firstLine(error)}`);
  } finally {
    await context.close().catch(() => {});
  }
}

/** What the picture's own bytes say against its plan: the pixel size and the weight. */
function pictureProblems(shot, buffer) {
  const problems = [];
  const { width, height } = imageSize(buffer);
  const shape = pictureShape({ width, height }, { fullPage: shot.fullPage });
  if (shape?.size !== shot.size || shape.scale !== shot.scale)
    problems.push(
      `The picture is ${width} × ${height} pixels, not the ${shot.viewport.width * shot.scale} × ${shot.viewport.height * shot.scale} of ${shot.size} at scale ${shot.scale}${shot.fullPage ? ' (or taller, as a whole page)' : ''}, so it was not saved.`,
    );
  if (buffer.length > pictureLimits.bytes)
    problems.push(
      `The picture has ${weight(buffer.length)}; a picture holds at most ${weight(pictureLimits.bytes)}, so it was not saved. ${findingCatalog['picture-heavy'].fix}`,
    );
  return { width, height, problems };
}

const escapeHtml = (text) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );

/**
 * One overview picture of the pictures taken, each with its file name and caption, to look at:
 * a small page rendered in the same browser, the pictures served from memory.
 */
async function writeSheet(browser, pictures, { title, file }) {
  const origin = 'http://shots.invalid';
  const figures = pictures
    .map(({ shot, name }, index) => {
      const width = Math.round((shot.viewport.width * sheetPictureHeight) / shot.viewport.height);
      return `<figure style="width:${width}px"><img src="${origin}/${index}.png" width="${width}" alt=""><figcaption><code>${escapeHtml(name)}</code>${shot.caption ? `<span>${escapeHtml(shot.caption)}</span>` : ''}</figcaption></figure>`;
    })
    .join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body { margin: 0; padding: 32px; background: #f4f4f5; color: #18181b; font: 14px/1.4 system-ui, sans-serif; }
h1 { margin: 0 0 24px; font-size: 18px; font-weight: 600; }
main { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 32px 24px; }
figure { margin: 0; }
img { display: block; height: auto; outline: 1px solid #d4d4d8; background: #fff; }
figcaption { display: grid; gap: 2px; margin-top: 8px; }
code { font: 12px/1.4 ui-monospace, monospace; overflow-wrap: anywhere; }
</style></head><body><h1>${escapeHtml(title)}</h1><main>
${figures}
</main></body></html>`;
  const context = await browser.newContext({
    viewport: { width: sheetWidth, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
  });
  try {
    const page = await context.newPage();
    await page.route('**/*', (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
      const picture = pictures[Number(/^\/(\d+)\.png$/.exec(pathname)?.[1] ?? -1)];
      return picture
        ? route.fulfill({ contentType: 'image/png', body: picture.buffer })
        : route.abort();
    });
    await page.goto(`${origin}/`, { waitUntil: 'load' });
    await mkdir(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: true, type: 'png' });
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * Takes the pictures of a project's marketplace page (`bitakit marketplace shots`): every scene
 * of `marketplace/shots.json` at the shots its sort's standard names, written to
 * `marketplace/screenshots/` under the standard file names.
 *
 * - `url`: an app that runs already. Without it the app that shows the item is started on a free
 *   port and stopped afterwards, also on failure: a plugin package's `playground/`, an app's own
 *   root.
 * - `scenes` (scene names) and `only` (shot ids) narrow what is taken; numbers and names stay
 *   those of the whole plan. `scale` is 1 or 2 (the standard's when unset).
 * - A full run also removes pictures with standard names that the plan no longer holds
 *   (`removed`); files with other names are never touched.
 * - `sheet` also writes one overview picture of the pictures taken (`.bitakit/shots-sheet.png`).
 * - `timeout` is the budget of one picture in milliseconds; `log(line)` receives progress.
 *
 * Returns the result of the command's `--json`. Whatever the developer fixes (no scene list, a
 * step that cannot be done, a dark page that stayed light, a heavy file) is a problem of the
 * result, with `ok: false`; a picture with a problem is not on disk afterwards. Throws
 * `CheckPageSetupError` when the project has no Playwright or no Chromium (the CLI exits with 2
 * and prints the commands), and an `Error` for an option that is no value of its kind.
 */
export async function takeShots({
  cwd = process.cwd(),
  url,
  scenes,
  only,
  scale,
  sheet = false,
  timeout = 60_000,
  log = () => {},
} = {}) {
  if (scale !== undefined && scale !== 1 && scale !== 2)
    throw new Error(`--scale takes 1 or 2 (got "${scale}").`);
  if (!Number.isInteger(timeout) || timeout <= 0)
    throw new Error(`--timeout takes milliseconds, for example 60000 (got "${timeout}").`);
  let origin = null;
  if (url !== undefined) {
    try {
      const parsed = new URL(url);
      if (/^https?:$/.test(parsed.protocol)) origin = parsed.origin;
    } catch {}
    if (!origin)
      throw new Error(`--url takes a full URL such as http://localhost:3000 (got "${url}").`);
  }

  const project = await findProject(cwd);
  const { root } = project;
  const sort = await projectSort(project);
  const result = {
    version: 1,
    ok: false,
    sort,
    url: origin,
    started: false,
    shots: [],
    removed: [],
    sheet: null,
    problems: [],
  };
  const finish = () => {
    result.ok = !result.problems.length && result.shots.every((shot) => !shot.problems.length);
    return result;
  };

  const read = await readScenes(root);
  if (!read.file) {
    result.problems.push(...read.problems);
    return finish();
  }
  const plan = planShots(read.file, { sort, scale });
  const selected = selectShots(plan.shots, { scenes, only });
  // More pictures than a page shows: the scene list is corrected first, nothing is taken.
  result.problems.push(...plan.problems, ...selected.problems);
  if (result.problems.length || !selected.shots.length) return finish();

  // Before a dev server is started: without a browser there is nothing to wait for.
  let chromium;
  try {
    chromium = loadChromium(root);
  } catch (error) {
    if (error instanceof CheckPageSetupError && error.commands === playwrightInstall)
      throw new CheckPageSetupError(
        'marketplace shots needs Playwright, and this project does not install it.',
        playwrightInstall,
      );
    throw error;
  }

  let server;
  let browser;
  try {
    if (!origin) {
      const directory = project.kind === 'plugin' ? path.join(root, 'playground') : root;
      const port = await freePort();
      const { framework, command, args } = await devServerCommand(directory, port, {
        installIn: root,
      });
      origin = `http://localhost:${port}`;
      log(
        `Starting ${project.kind === 'plugin' ? 'the playground' : 'the app'} (${framework} dev) at ${origin} …`,
      );
      server = await startDevServer({
        directory,
        command,
        args,
        probe: new URL(selected.shots[0].path, origin).href,
      });
      result.url = origin;
      result.started = true;
    }
    try {
      browser = await chromium.launch();
    } catch (error) {
      throw new CheckPageSetupError(`Chromium did not start: ${error.message.split('\n')[0]}`, [
        browserInstall,
      ]);
    }

    await mkdir(path.join(root, picturesFolder), { recursive: true });
    const taken = [];
    for (const shot of selected.shots) {
      const name = shot.file.slice(shot.file.lastIndexOf('/') + 1);
      const file = `${marketplaceFolder}/${shot.file}`;
      const entry = {
        file,
        listing: shot.file,
        scene: shot.scene,
        size: shot.size,
        dark: shot.dark,
        width: null,
        height: null,
        bytes: null,
        problems: [],
      };
      result.shots.push(entry);
      try {
        const buffer = await takeShot(browser, shot, { origin, timeout });
        const picture = pictureProblems(shot, buffer);
        Object.assign(entry, {
          width: picture.width,
          height: picture.height,
          bytes: buffer.length,
          problems: picture.problems,
        });
        if (!entry.problems.length) {
          await writeFile(path.join(root, file), buffer);
          // The overview is drawn from the bytes just written; without it they are let go.
          if (sheet) taken.push({ shot, name, buffer });
        }
      } catch (error) {
        if (!(error instanceof ShotsProblem)) throw error;
        entry.problems.push(error.message);
      }
      // A picture with a problem is not on disk, an earlier one of its name included: the page
      // check reads the folder and cannot know that a file there is older than the page.
      if (entry.problems.length) await rm(path.join(root, file), { force: true });
      log(
        entry.problems.length
          ? `${name}  ✖ ${entry.problems[0]}`
          : `${name}  ${entry.width} × ${entry.height}  ${weight(entry.bytes)}`,
      );
    }

    if (!scenes?.length && !only?.length) {
      const names = (await readdir(path.join(root, picturesFolder), { withFileTypes: true }))
        .filter((item) => item.isFile())
        .map((item) => item.name);
      for (const name of stalePictures(
        names,
        plan.shots.map((shot) => shot.file),
      )) {
        await rm(path.join(root, picturesFolder, name), { force: true });
        result.removed.push(`${picturesFolder}/${name}`);
      }
    }

    if (sheet && taken.length) {
      await writeSheet(browser, taken, {
        title: `${project.manifest.name ?? path.basename(root)}: ${taken.length} ${taken.length === 1 ? 'picture' : 'pictures'}`,
        file: path.join(root, sheetFile),
      });
      result.sheet = sheetFile;
      log(sheetFile);
    }
  } catch (error) {
    if (!(error instanceof ShotsProblem)) throw error;
    result.problems.push(error.message);
  } finally {
    await browser?.close().catch(() => {});
    await server?.stop();
  }
  return finish();
}

/** The result of `takeShots` as lines for a terminal. */
export function formatShots(result) {
  const label = pictureSets[result.sort]?.label.toLowerCase() ?? result.sort;
  const from = result.url
    ? ` ← ${result.url}${result.started ? ' (started for this run, stopped again)' : ''}`
    : '';
  const lines = [`Pictures of the marketplace page (${label})${from}`];
  if (result.shots.length) {
    lines.push('');
    const width = Math.max(...result.shots.map((shot) => shot.file.length));
    for (const shot of result.shots) {
      if (shot.problems.length) {
        lines.push(`  ✖ ${shot.file}`);
        for (const problem of shot.problems)
          lines.push(`      ${problem.replaceAll('\n', '\n      ')}`);
      } else
        lines.push(
          `  ✔ ${shot.file.padEnd(width)}  ${shot.width} × ${shot.height}  ${weight(shot.bytes)}`,
        );
    }
  }
  if (result.removed.length)
    lines.push(
      '',
      `Removed, no longer in ${shotsFile}:`,
      ...result.removed.map((file) => `  - ${file}`),
    );
  if (result.problems.length)
    lines.push(
      '',
      'To fix:',
      ...result.problems.map((problem) => `  - ${problem.replaceAll('\n', '\n    ')}`),
    );
  if (!result.shots.length && !result.problems.length)
    lines.push('', `${shotsFile} lists no scene, so there is no picture to take.`);
  if (result.sheet)
    lines.push(
      '',
      `Overview: ${result.sheet} (look at it: every page filled, no text cut off, no toast or badge)`,
    );
  lines.push(
    '',
    result.ok
      ? `Next: ${checkCommand}`
      : `Fix the problems above and run ${shotsCommand} again; then ${checkCommand}.`,
  );
  return lines;
}
