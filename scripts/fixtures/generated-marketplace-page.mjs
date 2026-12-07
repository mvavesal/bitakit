// The marketplace page of a generated plugin package, walked the way a developer or an agent
// walks it: the pictures from the scene list, the page check on the untouched skeleton, then the
// parts only a person makes (icon, cover, the words) and the check again, which must say ready.
// Nothing here calls a marketplace or npm.
import { execFile } from 'node:child_process';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const exec = promisify(execFile);

/** Runs `npx bitakit <args> --json` in `cwd`; answers the exit code and the parsed result. */
async function bitakit(cwd, ...args) {
  const done = await exec('npx', ['bitakit', ...args, '--json'], {
    cwd,
    env: { ...process.env, NO_COLOR: '1' },
    maxBuffer: 64 * 1024 * 1024,
  }).then(
    (result) => ({ code: 0, ...result }),
    (error) => ({ code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }),
  );
  try {
    return { code: done.code, result: JSON.parse(done.stdout) };
  } catch {
    throw new Error(
      `bitakit ${args.join(' ')} printed no JSON (exit ${done.code}):\n${done.stdout}\n${done.stderr}`,
    );
  }
}

const said = (result) => JSON.stringify(result, null, 2).slice(0, 4000);

/** What a feature's first scene is taken as, with each file's pixels at the standard's scale. */
const standardSet = [
  ['01-overview-laptop.png', 2880, 1800],
  ['02-overview-laptop-dark.png', 2880, 1800],
  ['03-overview-tablet.png', 1640, 2360],
  ['04-overview-phone.png', 780, 1688],
];

/**
 * `bitakit marketplace shots` on the fresh package: it starts the playground itself and writes
 * the standard set of the generated scene, each file at its standard size, and the sheet.
 */
export async function verifyShots(target) {
  const { code, result } = await bitakit(target, 'marketplace', 'shots', '--sheet');
  if (code !== 0 || !result.ok) throw new Error(`marketplace shots failed:\n${said(result)}`);
  if (!result.started) throw new Error('marketplace shots did not start the playground itself.');
  for (const [name, width, height] of standardSet) {
    const shot = result.shots.find((entry) => entry.file === `marketplace/screenshots/${name}`);
    if (!shot) throw new Error(`marketplace shots took no ${name}:\n${said(result.shots)}`);
    if (shot.width !== width || shot.height !== height)
      throw new Error(`${name} is ${shot.width} × ${shot.height}, not ${width} × ${height}.`);
    if (!(await stat(path.join(target, shot.file))).size) throw new Error(`${name} is empty.`);
  }
  if (!result.sheet || !(await stat(path.join(target, result.sheet))).size)
    throw new Error('marketplace shots wrote no overview sheet.');
}

/** The findings that keep a page from being ready. */
const blocking = (result) =>
  result.findings.filter((finding) => finding.level === 'error' || finding.level === 'standard');

/**
 * `bitakit marketplace check` on the skeleton with its pictures: not ready, and only for what a
 * person still has to make. Any other finding means the generator or the pictures command wrote
 * something the standard refuses.
 */
export async function verifySkeletonCheck(target) {
  const { code, result } = await bitakit(target, 'marketplace', 'check', '--offline');
  // The outline's "How to use it" holds only a note until a person writes it, so it counts as
  // missing; "What you get" already has its generated table.
  const expected = new Set([
    'icon-missing',
    'cover-missing',
    'summary-default',
    'text-short',
    'text-section-missing:how-to-use',
  ]);
  const names = blocking(result).map((finding) => finding.name);
  const unexpected = names.filter((name) => !expected.has(name));
  const missing = [...expected].filter((name) => !names.includes(name));
  if (code !== 1 || result.ready || unexpected.length || missing.length)
    throw new Error(
      `A fresh package's page check should answer exactly ${[...expected].join(', ')} (exit 1); it answered ${names.join(', ') || 'nothing'} (exit ${code}).\n${said(result)}`,
    );
}

/** Writes what only a person makes: a square icon, a 2:1 cover, the summary and the page text. */
export async function completePage(target) {
  const folder = path.join(target, 'marketplace');
  await writeFile(
    path.join(folder, 'icon.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#4f46e5"/><path d="M20 24h24M20 32h24M20 40h14" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg>\n',
  );
  // The cover: 1280 × 640 written at scale 2, as the standard asks.
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 640 },
      deviceScaleFactor: 2,
    });
    await page.setContent(
      '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#eef2ff;font:600 64px system-ui">Notes</body>',
    );
    await page.screenshot({ path: path.join(folder, 'cover.png') });
  } finally {
    await browser.close();
  }
  const listingFile = path.join(folder, 'listing.json');
  const listing = JSON.parse(await readFile(listingFile, 'utf8'));
  listing.summary = 'Keep short notes beside your work and find each one again from any page.';
  await writeFile(listingFile, `${JSON.stringify(listing, null, 2)}\n`);
  // The outline's notes become text; the generated tables between their markers stay.
  const textFile = path.join(folder, 'README.md');
  const sentence =
    'Entries are kept in the order they were added, each one can be removed on its own, and the whole list can be cleared after a confirmation. Other plugins can react when the list changes.';
  const text = (await readFile(textFile, 'utf8')).replace(
    /<!-- (?!BEGIN:|END:)[\s\S]*?-->/g,
    sentence,
  );
  await writeFile(textFile, text);
}

/** The completed page meets the standard: the check answers ready and exits with 0. */
export async function verifyReady(target) {
  const { code, result } = await bitakit(target, 'marketplace', 'check', '--offline');
  if (code !== 0 || !result.ready || blocking(result).length)
    throw new Error(`The completed page is not ready (exit ${code}):\n${said(result)}`);
}
