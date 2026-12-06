import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import envPaths from 'env-paths';
import { tokenVariable } from './marketplace-client.mjs';

// The publisher keys `bitakit login` received, kept on this computer: one per marketplace address
// and publisher, in one file in the user's config folder that only the user can read. A key in
// BITAKIT_MARKETPLACE_TOKEN always wins over this file (CI jobs and servers use only that).

/** Another folder for the keys file than the user's config folder. */
export const configVariable = 'BITAKIT_CONFIG_DIR';
const fileName = 'marketplace.json';

/** Where the keys are kept: `<config folder>/bitakit/marketplace.json`. */
export function keysFile(env = process.env) {
  const directory = env[configVariable] || envPaths('bitakit', { suffix: '' }).config;
  return path.join(directory, fileName);
}

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** The stored keys of every marketplace; an empty store when there is no file yet. */
async function readStore(env) {
  const file = keysFile(env);
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  if (text === undefined) return { version: 1, marketplaces: {} };
  let store;
  try {
    store = JSON.parse(text);
  } catch {
    store = undefined;
  }
  if (!isRecord(store) || !isRecord(store.marketplaces))
    throw new Error(
      `${file} is not a keys file this command wrote. Delete it and run bitakit login again.`,
    );
  return store;
}

/** Writes the store so that only the user can read it, replacing the file in one step. */
async function writeStore(env, store) {
  const file = keysFile(env);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const draft = `${file}.${process.pid}.tmp`;
  await writeFile(draft, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  // An existing file keeps its mode on write; make sure it is the narrow one.
  await chmod(draft, 0o600);
  await rename(draft, file);
}

const entriesOf = (store, site) => {
  const marketplace = store.marketplaces[site];
  if (!isRecord(marketplace) || !isRecord(marketplace.keys)) return [];
  return Object.values(marketplace.keys)
    .filter(
      (entry) => isRecord(entry) && typeof entry.token === 'string' && isRecord(entry.publisher),
    )
    .map((entry) => ({ ...entry, current: marketplace.current === entry.publisher.id }));
};

/** True for a stored key whose end date has passed. */
export const isExpired = (entry, now = Date.now()) =>
  typeof entry.key?.expiresAt === 'string' && new Date(entry.key.expiresAt).getTime() <= now;

/**
 * The keys stored for one marketplace: `{ token, key: { id, name, expiresAt }, publisher: { id,
 * name, slug }, savedAt, current }`, the publisher signed in last marked `current`.
 */
export async function storedKeys(site, env = process.env) {
  return entriesOf(await readStore(env), site);
}

/** Keeps a key for its marketplace and publisher, replacing an earlier one, and makes it current. */
export async function saveKey(site, entry, env = process.env) {
  const store = await readStore(env);
  const marketplace = isRecord(store.marketplaces[site]) ? store.marketplaces[site] : {};
  store.marketplaces[site] = {
    current: entry.publisher.id,
    keys: { ...(isRecord(marketplace.keys) ? marketplace.keys : {}), [entry.publisher.id]: entry },
  };
  await writeStore(env, store);
  return keysFile(env);
}

/** Forgets the keys of the given publishers of one marketplace. */
export async function removeKeys(site, publisherIds, env = process.env) {
  const store = await readStore(env);
  const marketplace = store.marketplaces[site];
  if (!isRecord(marketplace) || !isRecord(marketplace.keys)) return;
  for (const id of publisherIds) delete marketplace.keys[id];
  const left = Object.keys(marketplace.keys);
  if (!left.length) delete store.marketplaces[site];
  else if (!left.includes(marketplace.current)) marketplace.current = left[0];
  await writeStore(env, store);
}

/**
 * The key a command uses for a marketplace: the one in BITAKIT_MARKETPLACE_TOKEN, else the
 * stored key of the publisher named by `slug` (an item id's first part), else the key of the
 * publisher signed in last. Answers `{ token, source: 'environment' | 'stored', publisher? }`,
 * or undefined when there is none. A stored key past its end date throws and says what to do.
 */
export async function resolveKey(site, { env = process.env, slug, now = Date.now() } = {}) {
  if (env[tokenVariable]) return { token: env[tokenVariable], source: 'environment' };
  const keys = await storedKeys(site, env);
  const entry =
    (slug && keys.find((candidate) => candidate.publisher.slug === slug)) ||
    keys.find((candidate) => candidate.current) ||
    keys[0];
  if (!entry) return undefined;
  if (isExpired(entry, now))
    throw new Error(
      `The key for ${entry.publisher.name || entry.publisher.slug} on this computer ended on ${entry.key.expiresAt.slice(0, 10)}. Run bitakit login again.`,
    );
  return { token: entry.token, source: 'stored', publisher: entry.publisher };
}
