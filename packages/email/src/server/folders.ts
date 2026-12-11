import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  checkSystemEmail,
  systemEmailFileSchema,
  systemEmailTextSchema,
  type SystemEmail,
  type SystemEmailSource,
  type SystemEmailText,
} from '../system-emails.js';

// The base source of system emails: the folders of the plugins in the build, read at run time
// (`<plugin>/contributions/system-emails/<name>/email.json` and `<locale>.json` beside it).
// Generation only says where the folders are (`src/bitakit.gen.email.json`); nothing of an email
// is compiled in. Hosts that ship only traced files must ship these folders and the list
// (Next.js: `outputFileTracingIncludes`). Server only.

/** One plugin's folder of system emails; `directory` is relative to the app's root. */
export type SystemEmailFolder = { plugin: string; directory: string };
export type SystemEmailFolders = {
  folders: readonly SystemEmailFolder[];
  /** The app's root (default: the working directory). */
  root?: string;
  /**
   * Read the files again for every question instead of once (default: outside production, so an
   * edited text is used at once).
   */
  reload?: boolean;
};
/** The folder inside a plugin, and the list generation writes. */
export const systemEmailFolder = 'contributions/system-emails';
export const systemEmailFoldersFile = 'bitakit.gen.email.json';

const code = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code;
const missing = (error: unknown) => code(error) === 'ENOENT' || code(error) === 'ENOTDIR';
const reasons = (error: unknown) =>
  error instanceof SyntaxError
    ? 'is not valid JSON.'
    : error && typeof error === 'object' && 'issues' in error && Array.isArray(error.issues)
      ? (error.issues as { path: PropertyKey[]; message: string }[])
          .map((issue) => `${issue.path.join('.') || 'file'}: ${issue.message}`)
          .join(' ')
      : 'could not be read.';

/**
 * Every system email of the folders. Throws one error that lists every problem with its file, so
 * a mistake stops the start with the reasons instead of reaching an inbox.
 */
export async function readSystemEmailFolders(options: SystemEmailFolders): Promise<SystemEmail[]> {
  const root = path.resolve(/* turbopackIgnore: true */ options.root ?? process.cwd());
  const emails: SystemEmail[] = [];
  const problems: string[] = [];
  for (const folder of options.folders) {
    const directory = path.join(/* turbopackIgnore: true */ root, folder.directory);
    let names: string[];
    try {
      names = (await readdir(directory, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
    } catch (error) {
      if (missing(error)) continue;
      throw error;
    }
    for (const name of names) {
      const id = `${folder.plugin}.${name}`;
      const at = (file: string) => path.relative(root, path.join(directory, name, file));
      const read = async <T>(
        file: string,
        schema: { parse(value: unknown): T },
      ): Promise<T | null> => {
        try {
          const text = await readFile(
            path.join(/* turbopackIgnore: true */ directory, name, file),
            'utf8',
          );
          return schema.parse(JSON.parse(text));
        } catch (error) {
          problems.push(
            missing(error) ? `${at(file)} is missing.` : `${at(file)} ${reasons(error)}`,
          );
          return null;
        }
      };
      const definition = await read('email.json', systemEmailFileSchema);
      const texts: Record<string, SystemEmailText> = {};
      const files = (await readdir(path.join(/* turbopackIgnore: true */ directory, name)))
        .filter((file) => file.endsWith('.json') && file !== 'email.json')
        .sort();
      for (const file of files) {
        const text = await read(file, systemEmailTextSchema);
        if (text) texts[file.slice(0, -'.json'.length)] = text;
      }
      if (!definition) continue;
      const email: SystemEmail = { id, ...definition, texts };
      const wrong = checkSystemEmail(email, folder.plugin);
      if (wrong.length) problems.push(...wrong.map((problem) => `${id} (${at('')}): ${problem}`));
      else emails.push(email);
    }
  }
  if (problems.length) throw new Error(`System emails:\n- ${problems.join('\n- ')}`);
  return emails;
}

/** The folders as a source. Read once per process; with `reload` again for every question. */
export function folderSystemEmails(options: SystemEmailFolders): SystemEmailSource {
  const reload = options.reload ?? process.env.NODE_ENV !== 'production';
  let loaded: Promise<SystemEmail[]> | undefined;
  const list = () => {
    if (reload || !loaded) {
      loaded = readSystemEmailFolders(options);
      loaded.catch(() => {
        loaded = undefined;
      });
    }
    return loaded;
  };
  return {
    id: 'folder',
    list,
    find: async (id) => (await list()).find((email) => email.id === id) ?? null,
  };
}

/** The folders generation found (`src/bitakit.gen.email.json`); none while the file is not there. */
export async function generatedSystemEmailFolders(
  root = process.cwd(),
): Promise<SystemEmailFolder[]> {
  for (const directory of ['src', '.']) {
    try {
      const file = path.join(/* turbopackIgnore: true */ root, directory, systemEmailFoldersFile);
      const list: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (Array.isArray(list))
        return list.filter(
          (item): item is SystemEmailFolder =>
            typeof item?.plugin === 'string' && typeof item?.directory === 'string',
        );
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  return [];
}
