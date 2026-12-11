import { BlockList, isIP, type LookupFunction } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';

// Where a webhook (or any call to an address a customer typed) may send to (SSRF guard). Checked when a webhook is saved and again on every send.
// Production (strict): https only, no private, loopback, link-local or otherwise special addresses, no local names.
// Development (allowLoopback): additionally http and https to localhost, 127.0.0.0/8 and [::1]; other private networks
// stay blocked. DNS answers are checked inside the connection's own lookup (guardedLookup), so the address connected to is
// always the address checked (no DNS rebinding window); every delivery resolves again.

export const maxWebhookUrlLength = 2048;
const reasons = {
  invalid: 'Please enter a valid address.',
  https: 'Only https is allowed.',
  userinfo: 'Credentials in the address are not allowed.',
  private: 'Private or local addresses are not allowed.',
} as const;
/** A DNS answer (or literal address) the guard refused while connecting; deliver.ts reports "Target not allowed". */
export class TargetBlockedError extends Error {
  readonly code = 'WEBHOOK_TARGET_BLOCKED';
  constructor() {
    super('Target not allowed');
    this.name = 'TargetBlockedError';
  }
}

const blocked4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked4.addSubnet(network, prefix, 'ipv4');
const blocked6 = new BlockList();
// The design's list plus the deprecated site-local fec0::/10 and the local-use NAT64 prefix 64:ff9b:1::/48 (RFC 8215).
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
  ['100::', 64],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['64:ff9b:1::', 48],
] as const)
  blocked6.addSubnet(network, prefix, 'ipv6');
const loopback4 = new BlockList();
loopback4.addSubnet('127.0.0.0', 8, 'ipv4');

/** The eight 16-bit words of an IPv6 address (`::` compression and a dotted IPv4 tail allowed); null if malformed. */
function ipv6Words(address: string): number[] | null {
  if (isIP(address) !== 6 || address.includes('%')) return null;
  let text = address.toLowerCase();
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted) {
    const bytes = dotted[2].split('.').map(Number);
    text = `${dotted[1]}${((bytes[0] << 8) | bytes[1]).toString(16)}:${((bytes[2] << 8) | bytes[3]).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const part = (value: string) => (value ? value.split(':') : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const words = [
    ...head,
    ...Array<string>(halves.length === 2 ? missing : 0).fill('0'),
    ...tail,
  ].map((word) => (/^[0-9a-f]{1,4}$/.test(word) ? parseInt(word, 16) : NaN));
  return words.length === 8 && words.every(Number.isInteger) ? words : null;
}
/** IPv4 carried inside IPv6: mapped (::ffff:0:0/96), translated (::ffff:0:0:0/96), NAT64 (64:ff9b::/96) and the deprecated
 * IPv4-compatible form (::/96). These are judged as the IPv4 address they carry. */
function embeddedIPv4(words: readonly number[]): string | null {
  const zero = (from: number, to: number) => words.slice(from, to).every((word) => word === 0);
  const carries =
    (zero(0, 5) && words[5] === 0xffff) ||
    (zero(0, 4) && words[4] === 0xffff && words[5] === 0) ||
    (words[0] === 0x64 && words[1] === 0xff9b && zero(2, 6)) ||
    zero(0, 6);
  return carries
    ? [words[6] >> 8, words[6] & 0xff, words[7] >> 8, words[7] & 0xff].join('.')
    : null;
}

export type AddressClass = 'public' | 'loopback' | 'blocked';
/** Pure: how an IP address is treated. Zone ids, malformed values and every special-purpose range are blocked; loopback
 * (127.0.0.0/8, ::1) is its own class, allowed only in development. */
export function classifyAddress(address: string): AddressClass {
  if (typeof address !== 'string' || address.includes('%')) return 'blocked';
  const family = isIP(address);
  if (family === 4)
    return loopback4.check(address, 'ipv4')
      ? 'loopback'
      : blocked4.check(address, 'ipv4')
        ? 'blocked'
        : 'public';
  if (family !== 6) return 'blocked';
  const words = ipv6Words(address);
  if (!words) return 'blocked';
  if (words.slice(0, 7).every((word) => word === 0) && words[7] === 1) return 'loopback';
  const carried = embeddedIPv4(words);
  if (carried) return classifyAddress(carried);
  return blocked6.check(words.map((word) => word.toString(16)).join(':'), 'ipv6')
    ? 'blocked'
    : 'public';
}
const allowedAddress = (address: string, allowLoopback: boolean) => {
  const kind = classifyAddress(address);
  return kind === 'public' || (kind === 'loopback' && allowLoopback);
};
/** Names refused before DNS in strict mode (a trailing dot does not help). */
function localName(host: string): boolean {
  const name = host.toLowerCase().replace(/\.+$/, '');
  return (
    name === 'localhost' ||
    ['.localhost', '.local', '.internal', '.home.arpa'].some((suffix) => name.endsWith(suffix)) ||
    name === 'local' ||
    name === 'internal' ||
    name === 'home.arpa'
  );
}
/** The host as the socket uses it: IPv6 literals without brackets. */
export const socketHost = (url: URL) => url.hostname.replace(/^\[(.*)\]$/, '$1');

/** Pure: the normalized target (WHATWG URL: decimal, octal and hex IPv4 become dotted; the fragment is dropped) or the
 * reason it is refused. http only with allowLoopback and only for localhost, 127.0.0.0/8 and [::1]. */
export function checkTarget(
  input: unknown,
  options: { allowLoopback: boolean },
): { ok: true; url: URL } | { ok: false; reason: string } {
  if (typeof input !== 'string' || !input.trim() || input.length > maxWebhookUrlLength)
    return { ok: false, reason: reasons.invalid };
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: reasons.invalid };
  }
  url.hash = '';
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return { ok: false, reason: reasons.https };
  if (url.username || url.password) return { ok: false, reason: reasons.userinfo };
  const host = socketHost(url);
  if (!host || host.includes('%')) return { ok: false, reason: reasons.invalid };
  const literal = isIP(host) !== 0;
  const loopbackHost = literal
    ? classifyAddress(host) === 'loopback'
    : host.toLowerCase().replace(/\.$/, '') === 'localhost';
  if (url.protocol === 'http:') {
    if (!(options.allowLoopback && loopbackHost)) return { ok: false, reason: reasons.https };
  } else if (url.protocol !== 'https:') return { ok: false, reason: reasons.https };
  if (literal) {
    if (!allowedAddress(host, options.allowLoopback)) return { ok: false, reason: reasons.private };
  } else if (!options.allowLoopback && localName(host))
    return { ok: false, reason: reasons.private };
  return { ok: true, url };
}
/** An address the guard refused when it was saved; `message` is the short reason for the person. */
export class TargetRefusedError extends Error {
  readonly code = 'WEBHOOK_TARGET';
  constructor(reason: string) {
    super(reason);
    this.name = 'TargetRefusedError';
  }
}
/** checkTarget, throwing `TargetRefusedError`; returns the normalized URL. */
export function assertTarget(input: unknown, options: { allowLoopback: boolean }): URL {
  const result = checkTarget(input, options);
  if (!result.ok) throw new TargetRefusedError(result.reason);
  return result.url;
}

export type ResolvedAddress = { address: string; family: number };
/** Resolves a host name to every address (injectable for tests). */
export type Resolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;
export const systemResolver: Resolver = (hostname) =>
  dnsLookup(hostname, { all: true, order: 'verbatim' });

/** The `lookup` of the delivery's socket: resolves with `resolver`, refuses if ANY answer is not allowed (TargetBlockedError,
 * nothing is connected) and hands the checked addresses to the socket, which connects to one of exactly those. */
export function guardedLookup(
  allowLoopback: boolean,
  resolver: Resolver = systemResolver,
): LookupFunction {
  return (hostname, options, callback) => {
    const wanted: { family?: unknown; all?: boolean } =
      typeof options === 'object' && options ? options : {};
    resolver(hostname)
      .then((answers) => {
        if (!answers.length)
          throw Object.assign(new Error(`DNS: no address for ${hostname}`), { code: 'ENOTFOUND' });
        if (answers.some((answer) => !allowedAddress(answer.address, allowLoopback)))
          throw new TargetBlockedError();
        const family =
          wanted.family === 4 || wanted.family === 'IPv4'
            ? 4
            : wanted.family === 6 || wanted.family === 'IPv6'
              ? 6
              : 0;
        const usable = family ? answers.filter((answer) => answer.family === family) : [...answers];
        if (!usable.length)
          throw Object.assign(new Error(`DNS: no IPv${family} address for ${hostname}`), {
            code: 'ENOTFOUND',
          });
        if (wanted.all)
          callback(
            null,
            usable.map((answer) => ({ address: answer.address, family: answer.family })),
          );
        else callback(null, usable[0].address, usable[0].family);
      })
      .catch((error: NodeJS.ErrnoException) => callback(error, '', 0));
  };
}
