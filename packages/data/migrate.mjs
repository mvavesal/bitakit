import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, open, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { databaseTarget, removals, zenCommand, zenEnvironment } from './generate.mjs';
import { generateProject } from './project.mjs';

export { removals };

/** Statements in a migration that remove or rename something (PostgreSQL and MySQL). */
export function destructiveStatements(sql) {
  return sql
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !line.startsWith('--'))
    .filter((line) => /\bDROP\s+(TABLE|COLUMN)\b|\bRENAME\s+(TO|COLUMN)\b/i.test(line));
}

const zen = (args, env, cwd) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [zenCommand(), ...args], { stdio: 'inherit', env, cwd });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });

const folders = async (directory) =>
  (await readdir(directory, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

class Stop extends Error {}
export const isStop = (error) => error instanceof Stop;

/**
 * `bitakit-data migrate [dev|deploy|status]`.
 *
 * - `dev` (the default): joins the models, writes a migration for what changed and applies it.
 *   It refuses a change that removes or renames a table or column, or changes a column's type,
 *   and leaves nothing behind; `allowRemoval` accepts such a change on purpose.
 * - `deploy`: applies the migrations that are not yet in the database (production).
 * - `status`: says which migrations are applied.
 */
export async function migrate({
  root = process.cwd(),
  command = 'dev',
  name = 'models',
  allowRemoval = false,
  migrations: migrationsOption,
  log = console.log,
} = {}) {
  if (!['dev', 'deploy', 'status'].includes(command))
    throw new Stop('Use: bitakit-data migrate [dev|deploy|status]');
  const folder = await generateProject(root);
  const schema = path.join(folder, 'schema.zmodel');
  const described = await readFile(path.join(folder, 'tables.json'), 'utf8').catch(() => undefined);
  if (!described)
    throw new Stop(
      'No data models found. A plugin brings its tables as server/models/<name>.zmodel.',
    );
  const { tables } = JSON.parse(described);
  const { provider, url } = await databaseTarget(root);
  if (!url) throw new Stop(`DATABASE_URL is required for ${provider}.`);
  const env = zenEnvironment(process.env, { DATABASE_URL: url });
  const migrations = path.resolve(root, migrationsOption ?? path.join('db', 'migrations'));
  const lockFile = path.join(path.dirname(migrations), 'tables.lock.json');
  if (provider === 'sqlite') {
    // The schema engine fails opaquely when the file is missing; an empty file is an empty database.
    const file = url.replace(/^file:/, '');
    await mkdir(path.dirname(path.resolve(root, file)), { recursive: true });
    await (await open(path.resolve(root, file), 'a')).close();
  }
  const common = ['--schema', schema, '--no-version-check'];
  if (command !== 'dev') {
    // The command line writes a temporary file beside the migrations; inside the project that
    // reloads a running dev server, so these two read a copy.
    const scratch = await mkdtemp(path.join(os.tmpdir(), 'bitakit-data-'));
    try {
      const copy = path.join(scratch, 'migrations');
      await cp(migrations, copy, { recursive: true }).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      await mkdir(copy, { recursive: true });
      return await zen(['migrate', command, ...common, '--migrations', copy], env, root);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
  const lock = await readFile(lockFile, 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === 'ENOENT') return { tables: {} };
      throw error;
    });
  const lost = removals(lock.tables, tables);
  const refuse = (lines) =>
    new Stop(
      [
        'This change would lose data, so nothing was changed:',
        ...lines.map((line) => `  - ${line}`),
        '',
        'Tables only grow: add tables and columns, never remove, rename or retype one.',
        'A plugin that is switched off keeps its tables. To remove on purpose, run again with --allow-removal.',
      ].join('\n'),
    );
  if (lost.length && !allowRemoval) throw refuse(lost);
  await mkdir(migrations, { recursive: true });
  const before = new Set(await folders(migrations));
  const created = await zen(
    ['migrate', 'dev', '--create-only', '--name', name, ...common, '--migrations', migrations],
    env,
    root,
  );
  if (created !== 0) {
    // The tool asks a person before it writes a migration that loses stored values; without a
    // terminal it stops instead. Nothing was written.
    if (!process.stdin.isTTY)
      log(
        'No migration was written. If the message above asks for a confirmation (a table or column that still holds data would be removed), run this command in a terminal and answer it there.',
      );
    return created;
  }
  const added = (await folders(migrations)).filter((entry) => !before.has(entry));
  for (const entry of added) {
    const sql = await readFile(path.join(migrations, entry, 'migration.sql'), 'utf8').catch(
      () => '',
    );
    const statements = sql
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('--'));
    if (!statements.length) {
      // Nothing changed: the tool still wrote an empty migration.
      await rm(path.join(migrations, entry), { recursive: true, force: true });
      continue;
    }
    // SQLite rebuilds a table to alter it, which reads like a removal; the comparison above decides there.
    const destructive = provider === 'sqlite' ? [] : destructiveStatements(sql);
    if (destructive.length && !allowRemoval) {
      for (const other of added)
        await rm(path.join(migrations, other), { recursive: true, force: true });
      throw refuse(destructive);
    }
    log(`Migration ${entry} written.`);
  }
  const applied = await zen(
    ['migrate', 'deploy', ...common, '--migrations', migrations],
    env,
    root,
  );
  if (applied !== 0) return applied;
  await writeFile(lockFile, JSON.stringify({ provider, tables }, null, 2) + '\n');
  return 0;
}
