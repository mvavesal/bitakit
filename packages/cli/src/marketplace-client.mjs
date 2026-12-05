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
    /** `files`: `{ path, size, text? }`; answers `{ issues }` or `{ id, files: [{ path, url, headers }] }`. */
    start: (files) => call('publish.uploads.start', { files }),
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
    /** Deletes the key that makes the call on the marketplace (`bitakit logout`). */
    revoke: () => call('api-keys.current.revoke'),
    /** The draft as its item page; only the publisher's members can open it. */
    previewUrl: (id) => `${site}/publish/submissions/${encodeURIComponent(id)}`,
  };
}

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
