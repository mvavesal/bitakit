import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** This package adds no contribution kind: system emails are data, found by the generation step. */
export default function discovery() {
  return [];
}

const folder = path.join('contributions', 'system-emails');
const file = 'bitakit.gen.email.json';
const holdsEmails = async (directory) => {
  try {
    return (await readdir(directory, { withFileTypes: true })).some((entry) => entry.isDirectory());
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false;
    throw error;
  }
};

/**
 * The generation step: lists the `contributions/system-emails/` folders of every module in the
 * build (the app, each plugin folder, each plugin package) in `src/bitakit.gen.email.json`. The
 * files themselves are read at run time; only where they lie is written down. Paths are relative
 * to the app's root, with forward slashes.
 */
export async function generate({ root, directory, modules }) {
  const folders = [];
  for (const module of modules) {
    const emails = path.join(module.directory, folder);
    if (await holdsEmails(emails))
      folders.push({
        plugin: module.id,
        directory: path.relative(root, emails).split(path.sep).join('/'),
      });
  }
  const target = path.join(directory, file);
  if (!folders.length) {
    await rm(target, { force: true });
    return;
  }
  const content = JSON.stringify(folders, null, 2) + '\n';
  const current = await readFile(target, 'utf8').catch(() => null);
  if (current !== content) await writeFile(target, content);
}
