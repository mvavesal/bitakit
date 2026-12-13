import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { unpackStarter } from '@bitakit/cli';
import { parseItem } from './items.mjs';
import { downloadStarter, readStarterItem } from './starter.mjs';

// A local directory, link or special file is a conflict. Never follow it to compare contents.
const blocked = Symbol('blocked');
async function inspect(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
async function fingerprint(root, file, sizes) {
  let name = root;
  const parts = file.split('/');
  for (const [index, part] of parts.entries()) {
    name = path.join(name, part);
    const info = await inspect(name);
    if (!info) return null;
    if (index < parts.length - 1) {
      if (!info.isDirectory()) return blocked;
    } else if (!info.isFile() || !sizes.includes(info.size)) return blocked;
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(name)) hash.update(chunk);
  return hash.digest('hex');
}

async function snapshot(item, fetch) {
  const download = await downloadStarter(item, { fetch });
  try {
    const folder = await mkdtemp(path.join(tmpdir(), 'bitakit-compare-'));
    try {
      const files = await unpackStarter(download.archive, folder);
      const entries = new Map();
      for (const { path: file, size } of files) {
        const hash = await fingerprint(folder, file, [size]);
        if (typeof hash !== 'string' || entries.has(file))
          throw new Error('Ambiguous starter entry: ' + JSON.stringify(file));
        entries.set(file, { hash, size });
      }
      return { entries, variables: download.questions.map((q) => q.name) };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  } finally {
    await download.remove();
  }
}

/** Compare only paths changed between verified releases. Never install, run or modify the app. */
export async function compareStarter(directory, options, { fetch } = {}) {
  if (!directory) throw new Error('Name the existing project directory, for example ".".');
  const root = await realpath(directory);
  if (!(await inspect(path.join(root, 'package.json')))?.isFile())
    throw new Error('Compare from an existing app with a regular package.json.');
  const { id, version } = parseItem(options.starter);
  const read = async (requested) => {
    const item = await readStarterItem(requested ? id + '@' + requested : id, {
      marketplace: options.marketplace,
      fetch,
    });
    if (!item.version || (requested && item.version !== requested))
      throw new Error('The marketplace did not return the requested version of ' + id + '.');
    return item;
  };
  const base = await read(options.compareFrom);
  const next = await read(version);
  const before = await snapshot(base, fetch);
  const after = await snapshot(next, fetch);
  const files = [];
  for (const file of [...new Set([...before.entries.keys(), ...after.entries.keys()])].sort()) {
    const old = before.entries.get(file),
      incoming = after.entries.get(file);
    const from = old?.hash ?? null,
      to = incoming?.hash ?? null;
    if (from === to) continue;
    const local = await fingerprint(root, file, [old?.size, incoming?.size]);
    const change = !old ? 'add' : !incoming ? 'remove' : 'update';
    files.push({
      path: file,
      change,
      status: local === to ? 'applied' : local === from ? 'pending' : 'conflict',
    });
  }
  return {
    version: 1,
    id,
    from: base.version,
    to: next.version,
    publisher: next.publisher,
    official: next.official,
    product: next.product ?? null,
    setup: next.setup,
    addedVariables: after.variables.filter((name) => !before.variables.includes(name)),
    files,
  };
}

export function printComparison(report) {
  return [
    report.id +
      ' ' +
      report.from +
      ' → ' +
      report.to +
      ' · ' +
      (report.official ? 'Official' : 'Community') +
      ' · read only',
    ...(report.product ? ['Works with ' + report.product.name + ' ' + report.product.range] : []),
    ...report.files.map(
      (f) => f.status.padEnd(9) + ' ' + f.change.padEnd(7) + ' ' + JSON.stringify(f.path),
    ),
    ...(!report.files.length ? ['No upstream file changes.'] : []),
    ...report.addedVariables.map((key) => 'New setting ' + key),
    ...report.setup.map((step) => 'Setup · ' + JSON.stringify(step)),
    'Review conflicts before merging changes manually. No project files were written.',
  ].join('\n');
}
