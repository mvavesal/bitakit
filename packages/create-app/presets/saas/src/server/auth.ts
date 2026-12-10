import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import SQLite from 'better-sqlite3';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { organization, multiSession, twoFactor } from 'better-auth/plugins';
import { apiKey } from '@better-auth/api-key';

/** Accounts, sessions and organizations: Better Auth's own tables, in a file beside the app's database. */
const directory = path.join(process.cwd(), '.data');

/**
 * The key that signs sessions. A deployed app reads BETTER_AUTH_SECRET and does not start without
 * it. In development a key is made once and kept in `.data/` (never committed), so a new app runs
 * without set-up and people stay signed in across restarts.
 */
function secret() {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  if (process.env.NODE_ENV === 'production')
    throw new Error('Set BETTER_AUTH_SECRET: a long random text that signs the sessions.');
  const file = path.join(directory, 'auth-secret');
  if (!existsSync(file)) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return readFileSync(file, 'utf8').trim();
}

/**
 * The address people open the app at; sign-in accepts requests from it only. A deployed app names
 * it in BETTER_AUTH_URL. In development any port of this computer is accepted, so `npm run dev`
 * works on whichever port it starts.
 */
function address() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.NODE_ENV === 'production')
    throw new Error('Set BETTER_AUTH_URL: the address people open the app at.');
  return { allowedHosts: ['localhost:*', '127.0.0.1:*'], protocol: 'http' as const };
}

function options() {
  mkdirSync(directory, { recursive: true });
  return {
    baseURL: address(),
    secret: secret(),
    database: new SQLite(path.join(directory, 'auth.db')),
    emailAndPassword: { enabled: true },
    plugins: [
      organization({
        teams: { enabled: true },
        // A suspended membership; ./request-context.ts grants no organization access for it.
        schema: {
          member: {
            additionalFields: { disabled: { type: 'boolean', required: false, input: false } },
          },
        },
      }),
      multiSession(),
      twoFactor(),
      apiKey(),
    ],
  } satisfies BetterAuthOptions;
}

async function create() {
  const config = options();
  // Better Auth creates and updates its own tables; they are not part of `bitakit-data migrate`.
  const { runMigrations } = await getMigrations(config);
  await runMigrations();
  return betterAuth(config);
}

// Next route modules and development reloads share one instance: restart the dev server after
// changing this file.
const held = globalThis as typeof globalThis & { appAuth?: ReturnType<typeof create> };

/** This app's Better Auth, created on the first call with its tables in place. */
export function appAuth() {
  return (held.appAuth ??= create().catch((error) => {
    held.appAuth = undefined;
    throw error;
  }));
}
