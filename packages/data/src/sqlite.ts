import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { SqliteDialect } from '@zenstackhq/orm/dialects/sqlite';
import SQLite from 'better-sqlite3';

/**
 * A SQLite file as the app's database: `file`, else `DATABASE_URL` (`file:…`), else
 * `.data/app.db` in the project, which is where `bitakit-data migrate` creates the tables too.
 */
export function sqlite(options: { file?: string } = {}) {
  const url = process.env.DATABASE_URL;
  if (!options.file && url && !url.startsWith('file:'))
    throw new Error('DATABASE_URL must start with "file:" for SQLite.');
  const file = options.file ?? (url ? url.slice(5) : path.join(process.cwd(), '.data', 'app.db'));
  return new SqliteDialect({
    database: async () => {
      if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
      const connection = new SQLite(file);
      connection.pragma('foreign_keys = ON');
      connection.pragma('busy_timeout = 5000');
      connection.pragma('journal_mode = WAL');
      return connection;
    },
  });
}
