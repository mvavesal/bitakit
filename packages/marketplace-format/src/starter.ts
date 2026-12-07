// What a starter archive (`bitakit.starter@1`, see `starterFormat`) may hold. `bitakit publish`
// packs by these rules and `create-app --starter` checks them again before it unpacks; a
// marketplace applies them to every archive handed in, because a publisher key can upload any
// file. Reading the archive itself is the caller's part: this module has no Node APIs.

/**
 * What an unpacked starter holds at most. An archive is small while it is compressed, so the
 * limits count what it would write.
 */
export const starterLimits = Object.freeze({ files: 20_000, bytes: 200 * 1024 * 1024 });

/** The file whose variables a new app's creator is asked for (`.env.example`). */
export const starterSetupFile = '.env.example';

/** One entry of an archive: its path, its type as the `tar` library names it, a file's size. */
export type StarterEntry = { readonly path: string; readonly type: string; readonly size?: number };
/** One file of a starter: its path from the project root and its size in bytes. */
export type StarterFile = { readonly path: string; readonly size: number };

/** An entry's path without a leading `./` and a trailing slash. */
const entryPath = (value: string) => value.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');

/**
 * Why a path is never part of a starter, or undefined: environment files (all but
 * `.env.example`), installed dependencies and a Git repository.
 */
export function starterRefusal(file: string): string | undefined {
  const parts = file.split('/');
  const name = parts.at(-1)!;
  if (parts.includes('node_modules')) return 'installed dependencies';
  if (parts.includes('.git')) return 'a Git repository';
  if ((name === '.env' || name.startsWith('.env.')) && name !== starterSetupFile)
    return 'an environment file';
  return undefined;
}

/**
 * Checks a starter archive entry by entry, in the archive's order. `add` answers why the archive
 * is not a starter (stop reading then) or undefined: anything but files and folders (links above
 * all), a path that leaves the project, a path `starterRefusal` names, or more than
 * `starterLimits`. `end`, after the last entry, answers the same for an archive without a
 * `package.json` at its root. `files` are the files seen so far.
 */
export function starterCheck() {
  const files: StarterFile[] = [];
  let bytes = 0;
  return {
    files: files as readonly StarterFile[],
    add(entry: StarterEntry): string | undefined {
      const name = entryPath(entry.path);
      if (entry.type !== 'File' && entry.type !== 'Directory')
        return `${name} is a ${entry.type}; a starter holds only files and folders.`;
      if (
        entry.path.startsWith('/') ||
        entry.path.includes('\\') ||
        /^[a-zA-Z]:/.test(entry.path) ||
        name.split('/').some((part) => part === '..' || (part === '' && name !== ''))
      )
        return `${entry.path} is not a path inside the project.`;
      const reason = starterRefusal(name);
      if (reason) return `it holds ${name} (${reason}).`;
      if (entry.type !== 'File') return undefined;
      const size = entry.size ?? 0;
      bytes += size;
      if (files.push({ path: name, size }) > starterLimits.files)
        return `it holds more than ${starterLimits.files} files.`;
      if (bytes > starterLimits.bytes)
        return `it unpacks to more than ${starterLimits.bytes / (1024 * 1024)} MB.`;
      return undefined;
    },
    end: (): string | undefined =>
      files.some((file) => file.path === 'package.json')
        ? undefined
        : 'it has no package.json at its root.',
  };
}
