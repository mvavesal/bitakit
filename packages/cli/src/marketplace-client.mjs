import { openAsBlob } from 'node:fs';

/** The marketplace `bitakit publish` talks to unless told otherwise. */
export const defaultMarketplaceUrl = 'https://marketplace.bitakit.app';
/**
 * The variable a publisher key is read from first (CI jobs and servers use only this). Without it
 * a command uses the key `bitakit login` stored (marketplace-keys.mjs). Never an argument.
 */
export const tokenVariable = 'BITAKIT_MARKETPLACE_TOKEN';
export const urlVariable = 'BITAKIT_MARKETPLACE_URL';

/** A failed marketplace call: `code` and `status` as the site answered, `message` safe to show. */
export class MarketplaceError extends Error {
  constructor(message, { code, status, cause } = {}) {
    super(message, { cause });
    this.name = 'MarketplaceError';
    this.code = code;
    this.status = status;
  }
}

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * A marketplace's address without a trailing slash. Only https, or http on this machine, because
 * the publisher key travels to it in a header.
 */
export function marketplaceAddress(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`"${value}" is not a marketplace address such as ${defaultMarketplaceUrl}.`);
  }
  const local = localHosts.has(url.hostname) || url.hostname.endsWith('.localhost');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
    throw new Error(
      `Use an https:// marketplace address (got ${url.origin}); the publisher key is sent to it.`,
    );
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/**
 * The publishing operations of a marketplace site, called with a publisher key. The key goes only
 * to the site's own operations, in the `Authorization` header; files go straight to the addresses
 * `start` answers, without it. Every method rejects with `MarketplaceError`.
 */
export function createPublishClient({ url, token, source, fetch: request = fetch }) {
  const site = marketplaceAddress(url);
  // What to do about a refused key depends on where it came from.
  const refused =
    source === 'stored'
      ? 'The key on this computer may be revoked or expired: run bitakit login again.'
      : `Check ${tokenVariable}: the key may be wrong, expired or revoked.`;
  const call = async (operation, input) => {
    let response;
    let text;
    try {
      response = await request(`${site}/api/rpc/${operation}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: input === undefined ? undefined : JSON.stringify(input),
      });
      text = await response.text();
    } catch (error) {
      throw new MarketplaceError(`${site} could not be reached.`, { cause: error });
    }
    return answer(site, response, text, refused);
  };
  return {
    site,
    /** The publisher behind the key: `{ publisher: { slug, name, trust }, canSubmit, … }`. */
    overview: () => call('publish.overview'),
    /**
     * `files`: `{ path, size, text? }`; answers `{ issues }` or `{ id, files: [{ path, url, headers }] }`.
     * `page` says what the version means for the item's page (`{ mode: 'folder', digest }` or
     * `{ mode: 'keep' }`); send it only to a marketplace that answered `pageState`.
     */
    start: (files, page) => call('publish.uploads.start', { files, ...(page ? { page } : {}) }),
    /** Puts one local file at the address `start` answered for it. */
    async put(target, file) {
      const address = new URL(target.url, `${site}/`);
      let response;
      try {
        response = await request(address, {
          method: 'PUT',
          headers: target.headers ?? {},
          body: await openAsBlob(file),
        });
      } catch (error) {
        throw new MarketplaceError(`${target.path} could not be uploaded.`, { cause: error });
      }
      if (!response.ok)
        throw new MarketplaceError(
          `${target.path} could not be uploaded (${response.status} from ${address.host}).`,
          { status: response.status },
        );
    },
    /** Answers `{ id }` of the new draft, or `{ issues }`. */
    finish: (id) => call('publish.uploads.finish', { id }),
    /** Answers `{ status: 'submitted' | 'approved' }`. */
    submit: (id) => call('publish.submit', { id }),
    /**
     * What the marketplace knows about an item's page before a hand-in:
     * `{ exists, origin, digest, revision, pending, versionPublished }`. Undefined from a
     * marketplace without item pages, which takes versions as before.
     */
    async pageState(id, version) {
      try {
        return await call('publish.pages.state', { id, ...(version ? { version } : {}) });
      } catch (error) {
        if (unknownOperation(error)) return undefined;
        throw error;
      }
    },
    /**
     * Opens a page change: `{ text, files: [{ path, size }], origin, digest? }` (`text`: the
     * page as `bitakit.page@1` JSON). Answers `{ issues }` or `{ id, files }` like `start`.
     */
    pageStart: (input) => call('publish.pages.start', input),
    /** Answers `{ id }` of the page change kept as a draft, or `{ issues }`. */
    pageFinish: (id) => call('publish.pages.finish', { id }),
    /** Answers `{ status: 'submitted' | 'approved' }`. */
    pageSubmit: (id) => call('publish.pages.submit', { id }),
    /**
     * One of the publisher's items as its desk shows it: `{ latest, page, readme, revision,
     * origin, … }`, the page people see now with its README text.
     */
    async item(id) {
      try {
        return await call('publish.items.get', { id });
      } catch (error) {
        if (unknownOperation(error))
          throw new MarketplaceError(`${site} has no item pages yet.`, { cause: error });
        throw error;
      }
    },
    /** Tells the marketplace that the folder now holds the page at `revision`. */
    pageSynced: (id, digest, revision) =>
      call('publish.pages.synced', { id, digest, revision: revision ?? null }),
    /**
     * A public file of an item's page at a version, as a stream. Sent without the key: the
     * address may answer with a redirect into storage.
     */
    file: (id, version, name) => publicFile(site, request, id, version, name),
    /** Deletes the key that makes the call on the marketplace (`bitakit logout`). */
    revoke: () => call('api-keys.current.revoke'),
    /** The draft as its item page; only the publisher's members can open it. */
    previewUrl: (id) => `${site}/publish/submissions/${encodeURIComponent(id)}`,
    /** A page change as the item page it would give; only the publisher's members can open it. */
    pagePreviewUrl: (id) => `${site}/publish/pages/${encodeURIComponent(id)}`,
  };
}

const encodePath = (value) => value.split('/').map(encodeURIComponent).join('/');

/** A file a listing names, from the marketplace's public file route, as a stream. */
async function publicFile(site, request, id, version, name) {
  const address = `${site}/files/${encodePath(id)}/${encodeURIComponent(version)}/${encodePath(name)}`;
  let response;
  try {
    response = await request(address);
  } catch (error) {
    throw new MarketplaceError(`${name} could not be read from ${site}.`, { cause: error });
  }
  if (!response.ok || !response.body)
    throw new MarketplaceError(`${name} could not be read (${response.status}).`, {
      status: response.status,
    });
  return response.body;
}

/**
 * What everyone may read from a marketplace, without a key: one item at a version
 * (`/v1/items/<id>`: what its page shows and its listing) and the files a listing names. For
 * commands that only take from a marketplace, such as `create-app --starter`. `url` is the
 * marketplace; without it `BITAKIT_MARKETPLACE_URL` of `env`, else the BitaKit marketplace.
 * Rejects with `MarketplaceError`.
 */
export function createCatalogReader({ url, env = process.env, fetch: request = fetch } = {}) {
  const site = marketplaceAddress(url || env[urlVariable] || defaultMarketplaceUrl);
  return {
    site,
    /** The item at `version` (the newest without one); `NOT_FOUND` when the marketplace has none. */
    async item(id, version) {
      const address = `${site}/v1/items/${encodePath(id)}${
        version ? `?version=${encodeURIComponent(version)}` : ''
      }`;
      let response;
      let text;
      try {
        response = await request(address, { headers: { accept: 'application/json' } });
        text = await response.text();
      } catch (error) {
        throw new MarketplaceError(`${site} could not be reached.`, { cause: error });
      }
      if (response.status === 404)
        throw new MarketplaceError(
          `${site} has no item "${id}"${version ? ` at version ${version}` : ''}.`,
          { code: 'NOT_FOUND', status: 404 },
        );
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
      if (!response.ok || !body || typeof body !== 'object' || typeof body.id !== 'string')
        throw new MarketplaceError(
          `${site} sent an unexpected answer (${response.status}). Is it a BitaKit marketplace?`,
          { status: response.status },
        );
      return body;
    },
    file: (id, version, name) => publicFile(site, request, id, version, name),
  };
}

/** True for the answer of a site that does not have the operation (an older marketplace). */
const unknownOperation = (error) =>
  error instanceof MarketplaceError &&
  error.status === 404 &&
  error.message === 'Operation not found.';

/** Reads `{ "data": … }` or `{ "error": { code, message } }`; anything else is a failure. */
function answer(site, response, text, refused) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const error = body && typeof body === 'object' ? body.error : undefined;
  if (error && typeof error === 'object') {
    const message = typeof error.message === 'string' ? error.message : 'Something went wrong.';
    throw new MarketplaceError(
      response.status === 401
        ? `The marketplace refused the publisher key (${message}) ${refused}`
        : message,
      { code: typeof error.code === 'string' ? error.code : undefined, status: response.status },
    );
  }
  if (response.ok && body && typeof body === 'object' && !Array.isArray(body))
    return body.data === undefined ? {} : body.data;
  throw new MarketplaceError(
    `${site} sent an unexpected answer (${response.status}). Is it a BitaKit marketplace?`,
    { status: response.status },
  );
}

/** The name the `bitakit` command signs in under; the marketplace knows no other. */
export const loginClientId = 'bitakit-cli';
const deviceGrantType = 'urn:ietf:params:oauth:grant-type:device_code';

/**
 * A marketplace's terminal sign-in (OAuth 2.0 device authorization, RFC 8628): `start` asks for a
 * code the person confirms in the browser, `poll` asks whether they did. A confirmed sign-in
 * answers with a publisher key for the publisher the person chose there, never with their own
 * session. Rejects with `MarketplaceError`.
 */
export function createLoginClient({ url, fetch: request = fetch }) {
  const site = marketplaceAddress(url);
  const post = async (endpoint, body) => {
    let response;
    let text;
    try {
      response = await request(`${site}/api/auth/device/${endpoint}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      text = await response.text();
    } catch (error) {
      throw new MarketplaceError(`${site} could not be reached.`, { cause: error });
    }
    let answered;
    try {
      answered = JSON.parse(text);
    } catch {
      answered = undefined;
    }
    const data =
      answered && typeof answered === 'object' && !Array.isArray(answered) ? answered : {};
    return { status: response.status, ok: response.ok, data };
  };
  const failure = (status, data, fallback) =>
    new MarketplaceError(
      typeof data.error_description === 'string'
        ? data.error_description
        : typeof data.message === 'string'
          ? data.message
          : fallback,
      { code: typeof data.error === 'string' ? data.error : undefined, status },
    );
  const text = (value) => (typeof value === 'string' && value ? value : undefined);
  return {
    site,
    /**
     * Answers `{ deviceCode, userCode, address, expiresIn, interval }` (seconds); `address` is
     * the marketplace's own page for this code. `computer` names this machine on that page.
     */
    async start(computer) {
      const { status, ok, data } = await post('code', {
        client_id: loginClientId,
        ...(computer ? { device_name: computer } : {}),
      });
      if (status === 404)
        throw new MarketplaceError(
          `${site} does not offer signing in from a terminal. Create a key there under Settings › Organization › API keys and set ${tokenVariable}.`,
          { status },
        );
      if (!ok) throw failure(status, data, `${site} refused the sign-in (${status}).`);
      const deviceCode = text(data.device_code);
      const userCode = text(data.user_code);
      const address = text(data.verification_uri_complete);
      // Only the marketplace's own page is ever shown or opened.
      const own =
        address && URL.canParse(address) && new URL(address).origin === new URL(site).origin;
      if (!deviceCode || !userCode || !own)
        throw new MarketplaceError(
          `${site} sent an unexpected answer. Is it a BitaKit marketplace?`,
          { status },
        );
      return {
        deviceCode,
        userCode,
        address,
        expiresIn: Number(data.expires_in) > 0 ? Number(data.expires_in) : 600,
        interval: Number(data.interval) > 0 ? Number(data.interval) : 5,
      };
    },
    /**
     * One question to the marketplace. Answers `{ state: 'pending' }`, `{ state: 'slow' }` (ask
     * less often) or `{ state: 'done', token, expiresIn, key, publisher }`. Rejects when the
     * person denied the sign-in, the code expired or the marketplace gave no key.
     */
    async poll(deviceCode) {
      const { status, ok, data } = await post('publisher-key', {
        grant_type: deviceGrantType,
        device_code: deviceCode,
        client_id: loginClientId,
      });
      if (ok) {
        const token = text(data.access_token);
        const publisher = data.publisher;
        if (!token || !publisher || typeof publisher !== 'object' || !text(publisher.id))
          throw new MarketplaceError(`${site} confirmed the sign-in but sent no key.`, { status });
        return {
          state: 'done',
          token,
          expiresIn: Number(data.expires_in) > 0 ? Number(data.expires_in) : undefined,
          key: data.key && typeof data.key === 'object' ? data.key : {},
          publisher: {
            id: publisher.id,
            name: text(publisher.name) ?? '',
            slug: text(publisher.slug) ?? '',
          },
        };
      }
      if (data.error === 'authorization_pending') return { state: 'pending' };
      if (data.error === 'slow_down') return { state: 'slow' };
      if (data.error === 'access_denied')
        throw failure(
          status,
          {},
          `The sign-in was not confirmed: ${text(data.error_description) ?? 'it was denied on the marketplace'}`,
        );
      if (data.error === 'expired_token')
        throw failure(
          status,
          {},
          'The code expired before it was confirmed. Run bitakit login again.',
        );
      throw failure(status, data, `${site} refused the sign-in (${status}).`);
    },
  };
}
