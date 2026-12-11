import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { assertStorageKey, defineStorageProvider } from '../../../index.js';

// files.local: files on the server's own disk under one directory (default `.data/files`). Keys
// are checked and the resolved path must stay inside the directory, so no key reaches outside
// it. Writes are exclusive (through a temp file and a marker): a file is never overwritten.
// For one server; several servers need a shared place (an object store).
export default defineStorageProvider({
  label: 'Local disk',
  description: 'Files in the server’s file system.',
  config: z.strictObject({ directory: z.string().min(1).default('.data/files') }),
  create({ directory }) {
    const root = path.resolve(/* turbopackIgnore: true */ directory);
    const resolve = (key: string) => {
      const file = path.resolve(
        /* turbopackIgnore: true */ root,
        ...assertStorageKey(key).split('/'),
      );
      if (!file.startsWith(root + path.sep)) throw new Error('Storage key outside the directory.');
      return file;
    };
    return {
      async put(key, body) {
        const file = resolve(key);
        await mkdir(path.dirname(file), { recursive: true });
        const temp = `${file}.${randomUUID()}.tmp`;
        await writeFile(temp, body, { flag: 'wx' });
        try {
          // rename would replace an existing file; the exclusive marker refuses a second write.
          await writeFile(`${file}.lock`, '', { flag: 'wx' });
          await rename(temp, file);
        } catch (error) {
          await rm(temp, { force: true });
          throw error;
        }
      },
      async get(key) {
        try {
          const body = new Uint8Array(await readFile(resolve(key)));
          return { body, size: body.byteLength };
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
          throw error;
        }
      },
      async delete(key) {
        const file = resolve(key);
        await rm(file, { force: true });
        await rm(`${file}.lock`, { force: true });
      },
    };
  },
});
