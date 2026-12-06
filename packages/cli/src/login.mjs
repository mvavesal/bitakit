import { hostname } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createLoginClient,
  createPublishClient,
  defaultMarketplaceUrl,
  marketplaceAddress,
  MarketplaceError,
  tokenVariable,
  urlVariable,
} from './marketplace-client.mjs';
import {
  isExpired,
  keysFile,
  removeKeys,
  resolveKey,
  saveKey,
  storedKeys,
} from './marketplace-keys.mjs';

import { findProject } from './project.mjs';
import { itemIdPattern, readMarketplaceFolder } from './publish-listing.mjs';

// Signing a terminal in to a marketplace and what follows from it: `bitakit login`, `logout`,
// `whoami`, `marketplace status` and `marketplace open`. Every function answers a result object
// and never prints; `log` receives progress lines. A key is never part of a result.

const siteOf = (marketplace, env) =>
  marketplaceAddress(marketplace || env[urlVariable] || defaultMarketplaceUrl);

/** This computer's name for the marketplace's page and the key's name; a label only. */
const computerName = () =>
  hostname()
    .replace(/\.(local|lan|home)$/i, '')
    .slice(0, 64) || undefined;

/** A code as people compare it: two groups of four. */
const grouped = (code) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/**
 * Signs this computer in to a marketplace. The marketplace gives a code, the person confirms it
 * in the browser (signed in as always, for the publisher they have chosen there), and the
 * marketplace answers with a publisher key: for that one publisher, with an end date, listed and
 * revocable on the marketplace under Settings › Organization › API keys. The key is stored in
 * the user's config folder. `open(address)` opens the browser; without it the address is only
 * printed. Answers `{ ok, marketplace, publisher, key: { name, expiresAt }, file }`.
 */
export async function login({
  marketplace,
  env = process.env,
  fetch: request = fetch,
  log = () => {},
  open,
  wait = delay,
  computer = computerName(),
  now = Date.now,
} = {}) {
  const client = createLoginClient({ url: siteOf(marketplace, env), fetch: request });
  const started = await client.start(computer);
  log(`Code: ${grouped(started.userCode)}`);
  log(`Confirm it on ${started.address}`);
  if (open)
    await Promise.resolve()
      .then(() => open(started.address))
      // The address is printed; a browser that does not open is not a failure.
      .catch(() => log('The browser did not open; open the address yourself.'));
  log('Waiting for you to confirm in the browser…');

  const deadline = now() + started.expiresIn * 1000;
  let interval = started.interval;
  let answer;
  while (!answer) {
    await wait(interval * 1000);
    if (now() > deadline)
      throw new MarketplaceError(
        'The code expired before it was confirmed. Run bitakit login again.',
      );
    const polled = await client.poll(started.deviceCode);
    if (polled.state === 'done') answer = polled;
    // RFC 8628: after `slow_down` every later question waits five seconds longer.
    else if (polled.state === 'slow') interval += 5;
  }

  const expiresAt =
    typeof answer.key.expiresAt === 'string'
      ? answer.key.expiresAt
      : answer.expiresIn
        ? new Date(now() + answer.expiresIn * 1000).toISOString()
        : undefined;
  const key = {
    id: typeof answer.key.id === 'string' ? answer.key.id : undefined,
    name: typeof answer.key.name === 'string' ? answer.key.name : undefined,
    expiresAt,
  };
  const file = await saveKey(
    client.site,
    {
      token: answer.token,
      key,
      publisher: answer.publisher,
      savedAt: new Date(now()).toISOString(),
    },
    env,
  );
  return {
    version: 1,
    ok: true,
    marketplace: client.site,
    publisher: answer.publisher,
    key: { name: key.name, expiresAt },
    file,
    // A set variable wins over the stored key in every command.
    shadowed: Boolean(env[tokenVariable]),
  };
}

/**
 * Signs this computer out of a marketplace: each stored key is deleted on the marketplace and
 * then here; `publisher` (a slug) limits it to one. A key the marketplace cannot be asked about
 * is still removed here, and the result says so. Answers `{ ok, marketplace, removed: [{
 * publisher, revoked, note? }] }`.
 */
export async function logout({
  marketplace,
  publisher,
  env = process.env,
  fetch: request = fetch,
} = {}) {
  const site = siteOf(marketplace, env);
  const keys = (await storedKeys(site, env)).filter(
    (entry) => !publisher || entry.publisher.slug === publisher,
  );
  const removed = [];
  for (const entry of keys) {
    const client = createPublishClient({
      url: site,
      token: entry.token,
      source: 'stored',
      fetch: request,
    });
    const outcome = await client.revoke().then(
      () => ({ revoked: true }),
      (error) =>
        error instanceof MarketplaceError && error.status === 401
          ? // The marketplace no longer knows the key: it was revoked there or has expired.
            { revoked: true }
          : {
              revoked: false,
              note: `${error.message} The key may still work: revoke it on ${site} under Settings › Organization › API keys.`,
            },
    );
    removed.push({ publisher: entry.publisher, key: { name: entry.key?.name }, ...outcome });
  }
  await removeKeys(
    site,
    keys.map((entry) => entry.publisher.id),
    env,
  );
  return { version: 1, ok: true, marketplace: site, removed };
}

/** Asks the marketplace who a key publishes for: `{ state, publisher? }`. */
async function ask(site, token, source, request) {
  try {
    const { publisher } = await createPublishClient({
      url: site,
      token,
      source,
      fetch: request,
    }).overview();
    return { state: 'valid', publisher };
  } catch (error) {
    if (!(error instanceof MarketplaceError)) throw error;
    if (error.status === 401 || error.status === 403) return { state: 'refused' };
    return { state: 'unchecked', note: error.message };
  }
}

/**
 * Who this computer publishes as on a marketplace: the key in BITAKIT_MARKETPLACE_TOKEN when
 * set (it wins), and every stored key with its publisher, name, end date and whether the
 * marketplace still accepts it (`valid`, `expired`, `refused`, or `unchecked` when it could not
 * be asked). Answers `{ marketplace, environment, publishers, file }`.
 */
export async function whoami({
  marketplace,
  env = process.env,
  fetch: request = fetch,
  now = Date.now,
} = {}) {
  const site = siteOf(marketplace, env);
  const environment = env[tokenVariable]
    ? await ask(site, env[tokenVariable], 'environment', request)
    : undefined;
  const publishers = [];
  for (const entry of await storedKeys(site, env)) {
    const checked = isExpired(entry, now())
      ? { state: 'expired' }
      : await ask(site, entry.token, 'stored', request);
    publishers.push({
      id: entry.publisher.id,
      name: checked.publisher?.name ?? entry.publisher.name,
      slug: checked.publisher?.slug ?? entry.publisher.slug,
      current: entry.current,
      key: { name: entry.key?.name, expiresAt: entry.key?.expiresAt },
      state: checked.state,
      ...(checked.note ? { note: checked.note } : {}),
    });
  }
  return {
    version: 1,
    ok: true,
    marketplace: site,
    ...(environment
      ? {
          environment: {
            variable: tokenVariable,
            state: environment.state,
            ...(environment.publisher
              ? {
                  publisher: { name: environment.publisher.name, slug: environment.publisher.slug },
                }
              : {}),
            ...(environment.note ? { note: environment.note } : {}),
          },
        }
      : {}),
    publishers,
    file: keysFile(env),
  };
}

const noKey = (site) =>
  new Error(
    `No publisher key for ${site}: run bitakit login, or set ${tokenVariable} (CI jobs and servers).`,
  );

/**
 * What a publisher has handed in, newest first, and its items in the marketplace, read with this
 * computer's key (`publisher`: a slug, to choose among stored keys). Answers `{ marketplace,
 * publisher, canSubmit, items, versions: [{ id, item, version, title, status, note, updatedAt,
 * address }] }`; `address` is the draft's preview or the published item's page.
 */
export async function marketplaceStatus({
  marketplace,
  publisher,
  env = process.env,
  fetch: request = fetch,
} = {}) {
  const site = siteOf(marketplace, env);
  const key = await resolveKey(site, { env, slug: publisher });
  if (!key) throw noKey(site);
  const client = createPublishClient({
    url: site,
    token: key.token,
    source: key.source,
    fetch: request,
  });
  const overview = await client.overview();
  const list = (value) => (Array.isArray(value) ? value : []);
  const time = (entry) => String(entry.updatedAt ?? entry.submittedAt ?? entry.createdAt ?? '');
  const versions = list(overview.submissions)
    .slice()
    .sort((a, b) => time(b).localeCompare(time(a)))
    .map((entry) => ({
      id: entry.id,
      item: entry.itemId,
      version: entry.version,
      title: entry.title,
      status: entry.status,
      note: entry.note || undefined,
      updatedAt: time(entry) || undefined,
      address:
        entry.status === 'approved' ? `${site}/${entry.itemId}` : client.previewUrl(entry.id),
    }));
  return {
    version: 1,
    ok: true,
    marketplace: site,
    publisher: overview.publisher,
    canSubmit: overview.canSubmit === true,
    items: list(overview.items).map((item) => ({
      id: item.id,
      title: item.title,
      version: item.version,
      address: `${site}/${item.id}`,
    })),
    versions,
  };
}

/**
 * Where a publisher works on the marketplace's website: the desk page of this folder's item
 * (the id in `marketplace/listing.json`: its page editor and its versions), or the publisher's
 * desk when the folder names no item. `open(address)` opens the browser; without it the address
 * is only answered. Needs no key: the browser has the person's own sign-in, and nothing is asked
 * of the marketplace. Answers `{ marketplace, item, address, opened }`.
 */
export async function openDesk({ cwd = process.cwd(), marketplace, env = process.env, open } = {}) {
  const site = siteOf(marketplace, env);
  const project = await findProject(cwd).catch(() => undefined);
  const id = project ? (await readMarketplaceFolder(project.root)).typed.id : undefined;
  const item = typeof id === 'string' && itemIdPattern.test(id) ? id : undefined;
  const address = item ? `${site}/publish/items/${item}` : `${site}/publish`;
  let opened = false;
  if (open)
    opened = await open(address).then(
      () => true,
      () => false,
    );
  return { version: 1, ok: true, marketplace: site, item, address, opened };
}

/** The lines `bitakit marketplace open` prints. */
export function formatOpen(result) {
  const what = result.item ? `${result.item} on your desk` : 'Your desk';
  return [
    `${what}: ${result.address}`,
    result.opened
      ? 'Opened in your browser.'
      : 'Open the address in a browser where you are signed in to the marketplace.',
    ...(result.item
      ? []
      : [
          'Run it in a folder that was published (an "id" in marketplace/listing.json) to open that item.',
        ]),
  ];
}

const day = (value) => (typeof value === 'string' ? value.slice(0, 10) : undefined);
const named = (publisher) =>
  publisher?.name && publisher?.slug
    ? `${publisher.name} (${publisher.slug})`
    : publisher?.name || publisher?.slug || 'a publisher';

/** The lines `bitakit login` prints after a sign-in. */
export function formatLogin(result) {
  const { publisher, key, marketplace, shadowed } = result;
  return [
    `Signed in to ${marketplace} for ${named(publisher)}.`,
    `This computer has its own key${key.name ? ` ("${key.name}")` : ''}${day(key.expiresAt) ? ` until ${day(key.expiresAt)}` : ''}. It can hand in, submit and withdraw versions, page changes and product profiles for that publisher, and nothing else.`,
    `Revoke it with bitakit logout, or on the marketplace under Settings › Organization › API keys.`,
    ...(shadowed ? [`Note: ${tokenVariable} is set and wins over this key in every command.`] : []),
  ];
}

/** The lines `bitakit logout` prints. */
export function formatLogout(result) {
  if (!result.removed.length) return [`This computer has no key for ${result.marketplace}.`];
  return result.removed.flatMap((entry) => [
    entry.revoked
      ? `Signed out for ${named(entry.publisher)}: the key is deleted here and on the marketplace.`
      : `Removed the key for ${named(entry.publisher)} from this computer.`,
    ...(entry.note ? [`  ${entry.note}`] : []),
  ]);
}

const states = {
  valid: 'valid',
  expired: 'expired: run bitakit login again',
  refused: 'refused by the marketplace (revoked or expired): run bitakit login again',
  unchecked: 'not checked',
};

/** The lines `bitakit whoami` prints. */
export function formatWhoami(result) {
  const lines = [`Marketplace: ${result.marketplace}`];
  if (result.environment) {
    const { environment } = result;
    lines.push(
      environment.state === 'valid'
        ? `${environment.variable} is set and is used: it publishes for ${named(environment.publisher)}.`
        : `${environment.variable} is set and is used, but: ${states[environment.state]}${environment.note ? ` (${environment.note})` : ''}.`,
    );
  }
  if (!result.publishers.length)
    lines.push(
      result.environment
        ? 'No keys from bitakit login on this computer.'
        : 'Not signed in. Run bitakit login.',
    );
  for (const publisher of result.publishers)
    lines.push(
      `${publisher.current ? '*' : ' '} ${named(publisher)}: ${states[publisher.state]}${publisher.note ? ` (${publisher.note})` : ''}${publisher.key.name ? `, key "${publisher.key.name}"` : ''}${day(publisher.key.expiresAt) ? `, until ${day(publisher.key.expiresAt)}` : ''}`,
    );
  if (result.publishers.length > 1)
    lines.push(
      '* is the publisher signed in last; a command uses the key that matches its item id.',
    );
  return lines;
}

/** The lines `bitakit marketplace status` prints. */
export function formatStatus(result) {
  const lines = [
    `${named(result.publisher)} on ${result.marketplace}${result.publisher?.trust ? ` · ${result.publisher.trust}` : ''}`,
  ];
  if (!result.versions.length)
    lines.push('Nothing handed in yet. Run bitakit publish in a plugin package.');
  for (const entry of result.versions) {
    lines.push(
      `${entry.status.padEnd(9)} ${entry.item} ${entry.version}${day(entry.updatedAt) ? `  ${day(entry.updatedAt)}` : ''}`,
    );
    if (entry.note) lines.push(`          ${entry.note}`);
    lines.push(`          ${entry.address}`);
  }
  if (result.items.length) {
    lines.push('In the marketplace:');
    for (const item of result.items)
      lines.push(`  ${item.id}${item.version ? ` ${item.version}` : ''}  ${item.address}`);
  }
  return lines;
}
