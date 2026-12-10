import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import {
  checkTarget,
  guardedLookup,
  socketHost,
  TargetBlockedError,
  type Resolver,
} from './target.js';

// One HTTP POST of a webhook. Never throws: every outcome is a DeliveryResult with a short error.
// - The target is checked again (checkTarget) and every DNS answer inside the socket's lookup (guardedLookup).
// - node:http/https with agent: false: no connection pool, no proxy from the environment.
// - Redirects are never followed (3xx is a failure); success is 2xx.
// - One time limit for everything (10 s by default): connect, TLS, request and response.
// - At most 2 KB of the answer are read, then the socket is closed; only a short, cleaned text excerpt is kept, and only for
//   text/* and JSON answers. Nothing else of the answer is stored.
// No retries here: the caller's job is tried again by the queue.

export const deliveryLimits = {
  timeoutMs: 10_000,
  /** Bytes of the answer read at most. */
  responseBytes: 2048,
  /** Characters of the stored excerpt (MySQL keeps the column as VARCHAR(191)). */
  excerpt: 191,
  /** Characters of the stored error. */
  error: 160,
} as const;
export type DeliveryResult = {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  error: string | null;
  excerpt: string | null;
};
export type DeliverInput = {
  url: string;
  body: string;
  headers: Record<string, string>;
  allowLoopback: boolean;
  timeoutMs?: number;
  resolver?: Resolver;
  /** Aborts the delivery (a caller's own time limit); reported as a time-out. */
  signal?: AbortSignal;
};

export const deliveryErrors = {
  target: 'Target not allowed',
  unreachable: 'Target not reachable',
  tls: 'TLS error',
  dns: 'DNS error',
  redirect: 'Redirects are not followed.',
  secret: 'Secret not readable – please renew it',
} as const;
const seconds = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
export const timeoutError = (timeoutMs: number) =>
  `Timeout (${seconds.format(timeoutMs / 1000)} s)`;
const dnsCodes = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'EAI_FAIL',
  'EAI_NODATA',
  'EAI_NONAME',
  'ENODATA',
  'ESERVFAIL',
]);
const tlsCodes = new Set([
  'EPROTO',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'HOSTNAME_MISMATCH',
]);
class DeliveryTimeout extends Error {
  constructor() {
    super('timeout');
    this.name = 'DeliveryTimeout';
  }
}

/** The short error of a failed connection (no internals, no addresses, never a secret). */
export function deliveryError(
  error: unknown,
  timeoutMs: number = deliveryLimits.timeoutMs,
): string {
  if (error instanceof TargetBlockedError) return deliveryErrors.target;
  const failure = error as {
    name?: string;
    code?: string;
    message?: string;
    cause?: { name?: string };
  } | null;
  if (
    error instanceof DeliveryTimeout ||
    failure?.name === 'AbortError' ||
    failure?.name === 'TimeoutError' ||
    failure?.cause?.name === 'TimeoutError' ||
    failure?.code === 'ETIMEDOUT' ||
    failure?.code === 'ABORT_ERR'
  )
    return timeoutError(timeoutMs);
  const code = String(failure?.code ?? '');
  if (dnsCodes.has(code)) return deliveryErrors.dns;
  if (
    tlsCodes.has(code) ||
    code.startsWith('ERR_SSL') ||
    code.startsWith('ERR_TLS') ||
    /\b(?:SSL|TLS)\b/.test(String(failure?.message ?? ''))
  )
    return deliveryErrors.tls;
  return deliveryErrors.unreachable;
}
/** null for 2xx; 3xx are never followed; anything else "HTTP <code>". */
export function statusError(status: number): string | null {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) return deliveryErrors.redirect;
  return `HTTP ${status}`;
}
/** Text excerpt of an answer: control and bidi characters removed, whitespace collapsed, at most 191 characters. */
export function excerptOf(bytes: Buffer, contentType: string | undefined): string | null {
  if (!/^\s*(?:text\/|application\/(?:[\w.+-]*\+)?json\b)/i.test(contentType ?? '')) return null;
  const text = bytes
    .toString('utf8')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿�]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? Array.from(text).slice(0, deliveryLimits.excerpt).join('') : null;
}

/** Sends one signed body. `headers` come from signer.signedHeaders. */
export function deliver(input: DeliverInput): Promise<DeliveryResult> {
  const started = performance.now();
  const timeoutMs = input.timeoutMs ?? deliveryLimits.timeoutMs;
  const elapsed = () => Math.max(0, Math.round(performance.now() - started));
  const target = checkTarget(input.url, { allowLoopback: input.allowLoopback });
  if (!target.ok)
    return Promise.resolve({
      ok: false,
      httpStatus: null,
      durationMs: elapsed(),
      error: deliveryErrors.target,
      excerpt: null,
    });
  const url = target.url;
  const host = socketHost(url);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: Omit<DeliveryResult, 'durationMs'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ...result,
        durationMs: elapsed(),
        error: result.error ? result.error.slice(0, deliveryLimits.error) : null,
      });
    };
    const failed = (error: unknown) =>
      finish({
        ok: false,
        httpStatus: null,
        error: deliveryError(error, timeoutMs),
        excerpt: null,
      });
    let request: http.ClientRequest | undefined;
    // One limit for the whole delivery (connect, TLS, request and answer).
    const timer = setTimeout(() => {
      failed(new DeliveryTimeout());
      request?.destroy(new DeliveryTimeout());
    }, timeoutMs);
    if (input.signal?.aborted) {
      failed(new DeliveryTimeout());
      return;
    }
    input.signal?.addEventListener(
      'abort',
      () => {
        failed(new DeliveryTimeout());
        request?.destroy(new DeliveryTimeout());
      },
      { once: true },
    );
    try {
      const options: https.RequestOptions = {
        protocol: url.protocol,
        hostname: host,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: {
          ...input.headers,
          'content-length': String(Buffer.byteLength(input.body, 'utf8')),
        },
        agent: false,
        lookup: guardedLookup(input.allowLoopback, input.resolver),
        timeout: timeoutMs,
        ...(url.protocol === 'https:' && isIP(host) === 0 ? { servername: host } : {}),
      };
      request = (url.protocol === 'https:' ? https : http).request(options, (response) => {
        const status = response.statusCode ?? 0;
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () => {
          finish({
            ok: status >= 200 && status < 300,
            httpStatus: status,
            error: statusError(status),
            excerpt: excerptOf(Buffer.concat(chunks), response.headers['content-type']),
          });
          response.destroy();
        };
        response.on('data', (chunk: Buffer) => {
          if (size < deliveryLimits.responseBytes) {
            const part = chunk.subarray(0, deliveryLimits.responseBytes - size);
            chunks.push(part);
            size += part.length;
          }
          if (size >= deliveryLimits.responseBytes) done();
        });
        response.on('end', done);
        // The receiver answered: a broken or endless body keeps its status.
        response.on('error', done);
        response.on('close', done);
      });
      request.on('timeout', () => request?.destroy(new DeliveryTimeout()));
      request.on('error', failed);
      request.end(input.body);
    } catch (error) {
      failed(error);
    }
  });
}
