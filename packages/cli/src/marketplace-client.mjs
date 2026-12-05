import { openAsBlob } from 'node:fs';

/** The marketplace `bitakit publish` talks to unless told otherwise. */
export const defaultMarketplaceUrl = 'https://marketplace.bitakit.app';
/** Where a publisher key is read from; it is never read from a file or an argument. */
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
export function createPublishClient({ url, token, fetch: request = fetch }) {
  const site = marketplaceAddress(url);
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
    return answer(site, response, text);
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
    /** The draft as its item page; only the publisher's members can open it. */
    previewUrl: (id) => `${site}/publish/submissions/${encodeURIComponent(id)}`,
  };
}

/** Reads `{ "data": … }` or `{ "error": { code, message } }`; anything else is a failure. */
function answer(site, response, text) {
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
        ? `The marketplace refused the publisher key (${message}) Check ${tokenVariable}: the key may be wrong, expired or revoked.`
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
