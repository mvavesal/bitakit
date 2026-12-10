// Exact decimals as canonical strings ("-12.50"), never binary floating point: comparing, checking the scale and rounding
// work on BigInt digits. Display formatting is separate and never changes the stored text.

const pattern = /^(-)?(\d+)(?:\.(\d+))?$/;
type Parts = { negative: boolean; whole: string; fraction: string };

function parts(text: string): Parts | null {
  const match = pattern.exec(text);
  if (!match) return null;
  return {
    negative: match[1] === '-',
    whole: match[2]!.replace(/^0+(?=\d)/, ''),
    fraction: match[3] ?? '',
  };
}
const isZero = (p: Parts) => /^0*$/.test(p.whole + p.fraction);

/** The canonical form ("007.50" → "7.50", "-0" → "0"), or null for anything that is not a plain decimal. Trailing zeros stay. */
export function canonicalDecimal(text: string): string | null {
  const p = parts(text.trim());
  if (!p) return null;
  return `${p.negative && !isZero(p) ? '-' : ''}${p.whole}${p.fraction ? `.${p.fraction}` : ''}`;
}
export const isDecimal = (value: unknown): value is string =>
  typeof value === 'string' && canonicalDecimal(value) === value;
/** Digits after the point. */
export const decimalScale = (text: string) => parts(text)?.fraction.length ?? 0;

const scaled = (p: Parts, scale: number) =>
  (p.negative ? -1n : 1n) * BigInt(p.whole + p.fraction.padEnd(scale, '0'));
/** -1, 0 or 1; both must be decimals. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const x = parts(a);
  const y = parts(b);
  if (!x || !y) throw new Error(`Not a decimal: ${!x ? a : b}`);
  const scale = Math.max(x.fraction.length, y.fraction.length);
  const left = scaled(x, scale);
  const right = scaled(y, scale);
  return left < right ? -1 : left > right ? 1 : 0;
}

export type Rounding = 'half-even' | 'half-up';
/** Rounds to at most `scale` digits after the point (half-even: banker's rounding; half-up: away from zero on .5). */
export function roundDecimal(text: string, scale: number, mode: Rounding = 'half-even'): string {
  const p = parts(text);
  if (!p) throw new Error(`Not a decimal: ${text}`);
  if (p.fraction.length <= scale) return canonicalDecimal(text)!;
  const divisor = 10n ** BigInt(p.fraction.length - scale);
  const digits = BigInt(p.whole + p.fraction);
  let kept = digits / divisor;
  const rest = digits % divisor;
  if (rest * 2n > divisor || (rest * 2n === divisor && (mode === 'half-up' || kept % 2n === 1n)))
    kept += 1n;
  const raw = kept.toString().padStart(scale + 1, '0');
  const whole = scale ? raw.slice(0, -scale) : raw;
  const fraction = scale ? raw.slice(-scale) : '';
  return canonicalDecimal(`${p.negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`)!;
}

function separators(locale: string) {
  const formatted = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return {
    group: formatted.find((part) => part.type === 'group')?.value ?? ',',
    decimal: formatted.find((part) => part.type === 'decimal')?.value ?? '.',
  };
}
/** For display only: grouped digits with the locale's separators, the fraction padded to `scale` (the stored text is unchanged). */
export function formatDecimal(text: string, locale: string, scale?: number): string {
  const p = parts(text);
  if (!p) return text;
  const { group, decimal } = separators(locale);
  const whole = p.whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const fraction =
    scale !== undefined && p.fraction.length < scale ? p.fraction.padEnd(scale, '0') : p.fraction;
  return `${p.negative && !isZero(p) ? '-' : ''}${whole}${fraction ? `${decimal}${fraction}` : ''}`;
}
/**
 * Typed text to a canonical decimal, or null while it is not one yet ("", "-", "1,"). One separator is always the decimal
 * point ("12,5" and "12.5" both mean twelve and a half); with both kinds the last one is the decimal point and the others
 * group digits. Spaces and apostrophes are ignored.
 */
export function parseTypedDecimal(input: string): string | null {
  const text = input.replace(/[\s  ']/g, '');
  const last = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  const plain =
    last < 0 ? text : `${text.slice(0, last).replace(/[.,]/g, '')}.${text.slice(last + 1)}`;
  return canonicalDecimal(plain);
}
