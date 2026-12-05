import { execFile } from 'node:child_process';
import { lstat, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { create, entries, extract, list } from 'tar';
import { fileHash } from './publish-page.mjs';

// A starter (`bitakit.starter@1`, the format `@bitakit/marketplace` defines): a complete app as
// one gzipped tar archive, its paths relative to the project root. `bitakit publish` packs it
// from an app's folder; `create-app --starter` unpacks it into a new one. Both sides apply the
// same rules about what a starter never holds.

/** The kind of every starter: it follows from the archive's format and is never chosen. */
export const starterKind = 'bitakit.starter';
export const starterFormat = 'bitakit.starter@1';
/** The file whose variables a new app's creator is asked for; always part of a starter. */
export const setupFile = '.env.example';

/**
 * What an unpacked starter may hold at most. An archive is small when it is compressed, so the
 * limits count what it would write.
 */
export const starterLimits = { files: 20_000, bytes: 200 * 1024 * 1024 };

/** Folders a starter never needs: what a build writes. Left out when packing. */
const buildOutput = new Set(['.next', '.output', '.vercel', '.turbo']);

/**
 * Why a path is never part of a starter, or undefined: environment files (all but
 * `.env.example`), installed dependencies and the Git repository. Packing leaves these out and
 * unpacking refuses an archive that holds one.
 */
export function starterRefusal(file) {
  const parts = file.split('/');
  const name = parts.at(-1);
  if (parts.includes('node_modules')) return 'installed dependencies';
  if (parts.includes('.git')) return 'a Git repository';
  if ((name === '.env' || name.startsWith('.env.')) && name !== setupFile)
    return 'an environment file';
  return undefined;
}

/** Why packing leaves a path out: the rules above, build output and the item's own page. */
function leftOutReason(file, pageFolder) {
  const parts = file.split('/');
  if (parts[0] === pageFolder) return "the item's page";
  if (parts.some((part) => buildOutput.has(part))) return 'build output';
  return starterRefusal(file);
}

const run = promisify(execFile);

/**
 * The files of an app that its starter holds: what Git tracks or would track (not ignored), as
 * `{ path, size }` in path order, and `leftOut` with the reason for each path the rules keep
 * out. `.env.example` is always included when the app has one, also where `.gitignore` covers
 * `.env*`. `pageFolder` is the folder of the item's page (`marketplace`), which never ships.
 * Throws when the folder is not in a Git repository: there is no other list of what belongs.
 */
export async function starterArchiveFiles(root, { pageFolder, exec = run } = {}) {
  let listed;
  try {
    ({ stdout: listed } = await exec(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
      { cwd: root, maxBuffer: 256 * 1024 * 1024 },
    ));
  } catch (error) {
    throw new Error(
      error.code === 'ENOENT'
        ? 'A starter holds the files Git tracks, and git was not found on this computer.'
        : `A starter holds the files Git tracks, and ${root} is not in a Git repository. Run "git init" there (a commit is not needed) and try again.`,
      { cause: error },
    );
  }
  const files = [];
  const leftOut = [];
  for (const file of [...new Set(listed.split('\0').filter(Boolean))].sort()) {
    const reason = leftOutReason(file, pageFolder);
    if (reason) {
      leftOut.push({ path: file, reason });
      continue;
    }
    // Gone from the folder but still in Git's index: not part of what is published.
    const found = await lstat(path.join(root, file)).catch(() => undefined);
    if (found?.isSymbolicLink()) leftOut.push({ path: file, reason: 'a symbolic link' });
    else if (found?.isFile()) files.push({ path: file, size: found.size });
  }
  if (!files.some((file) => file.path === setupFile)) {
    const found = await lstat(path.join(root, setupFile)).catch(() => undefined);
    if (found?.isFile()) files.push({ path: setupFile, size: found.size });
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }
  return { files, leftOut };
}

/**
 * Packs `files` (paths relative to `root`) into the archive at `file`. The same content gives the
 * same tar bytes on every computer: no owner, no times of this machine. Answers the archive's
 * `{ size, sha256 }`.
 */
export async function packStarter(root, files, file) {
  await create(
    {
      file,
      cwd: root,
      gzip: true,
      portable: true,
      // npm's own fixed time for packed files; unpacking gives every file the current time.
      mtime: new Date('1985-10-26T08:15:00.000Z'),
      noDirRecurse: true,
      strict: true,
    },
    // The library reads a leading "@" as "add the entries of this archive".
    files.map((entry) => (entry.path.startsWith('@') ? `./${entry.path}` : entry.path)),
  );
  return { size: (await stat(file)).size, sha256: await fileHash(file) };
}

/** An entry's path without a leading `./` and a trailing slash, as the rules read it. */
const entryPath = (value) => value.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');

/**
 * Reads a starter archive without writing anything and answers its files as `{ path, size }`.
 * Throws for an archive a starter never is: anything but files and folders (links above all),
 * a path that leaves the folder, an environment file, dependencies, a repository, more than
 * `starterLimits`, or no `package.json` at its root.
 */
export async function readStarter(file) {
  const files = [];
  let bytes = 0;
  const refuse = (message) => {
    throw new Error(`This is not a starter archive: ${message}`);
  };
  try {
    await list({
      file,
      onEntry(entry) {
        const name = entryPath(entry.path);
        if (entry.type !== 'File' && entry.type !== 'Directory')
          refuse(`${name} is a ${entry.type}; a starter holds only files and folders.`);
        if (
          entry.path.startsWith('/') ||
          entry.path.includes('\\') ||
          /^[a-zA-Z]:/.test(entry.path) ||
          name.split('/').some((part) => part === '..' || (part === '' && name !== ''))
        )
          refuse(`${entry.path} is not a path inside the project.`);
        const reason = starterRefusal(name);
        if (reason) refuse(`it holds ${name} (${reason}).`);
        if (entry.type !== 'File') return;
        bytes += entry.size ?? 0;
        if (files.push({ path: name, size: entry.size ?? 0 }) > starterLimits.files)
          refuse(`it holds more than ${starterLimits.files} files.`);
        if (bytes > starterLimits.bytes)
          refuse(`it unpacks to more than ${starterLimits.bytes / (1024 * 1024)} MB.`);
      },
    });
  } catch (error) {
    if (/^This is not a starter archive/.test(error.message)) throw error;
    throw new Error('This is not a starter archive: it could not be read as a gzipped tar file.', {
      cause: error,
    });
  }
  if (!files.some((entry) => entry.path === 'package.json'))
    refuse('it has no package.json at its root.');
  return files;
}

/**
 * The text of one file of a starter archive (such as `.env.example`), or undefined when the
 * archive has no such file. Call it for an archive `readStarter` accepted.
 */
export async function starterText(file, name) {
  for await (const entry of entries(await readFile(file), {
    filter: (path_) => entryPath(path_) === name,
  }))
    if (entry.type === 'File') return entry.text();
  return undefined;
}

/**
 * Unpacks a starter archive into the existing folder `target` after `readStarter` accepted it.
 * Only files and folders are written, never through a link and never outside `target` (the
 * library's own protections stay on); files get the current time. Answers the files written.
 */
export async function unpackStarter(file, target) {
  const files = await readStarter(file);
  await extract({
    file,
    cwd: target,
    strict: true,
    noMtime: true,
    filter: (_path, entry) => entry.type === 'File' || entry.type === 'Directory',
  });
  return files;
}
