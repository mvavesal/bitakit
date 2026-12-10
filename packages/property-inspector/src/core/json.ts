// Plain JSON values and JSON Pointer paths (RFC 6901), the only way the Inspector addresses a property. Pointers are
// parsed strictly: prototype-related keys are refused, objects are only read through own properties, and arrays only
// through existing numeric indices, so a crafted path can never reach Object.prototype.

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };
/** '' is the object itself, '/presentation/alignment' a nested property. */
export type JsonPointer = string;

/** A refused change or an unusable path; `code` is stable (path.invalid, path.unsafe, path.unknown, path.readonly, session.busy …). */
export class InspectorError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'InspectorError';
  }
}

const unsafe = new Set(['__proto__', 'prototype', 'constructor']);

export function parsePointer(pointer: JsonPointer): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/'))
    throw new InspectorError('path.invalid', `"${pointer}" is not a JSON Pointer.`);
  return pointer
    .slice(1)
    .split('/')
    .map((part) => {
      const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
      if (unsafe.has(key))
        throw new InspectorError('path.unsafe', `The key "${key}" is not allowed in a path.`);
      return key;
    });
}
export const toPointer = (segments: readonly (string | number)[]): JsonPointer =>
  segments
    .map((segment) => `/${String(segment).replace(/~/g, '~0').replace(/\//g, '~1')}`)
    .join('');
export const joinPointer = (base: JsonPointer, relative: JsonPointer): JsonPointer =>
  relative === '' ? base : `${base}${relative}`;
/** True when `path` is `prefix` or below it. */
export const isUnder = (path: JsonPointer, prefix: JsonPointer) =>
  prefix === '' || path === prefix || path.startsWith(`${prefix}/`);
/** `path` relative to `prefix` (which must contain it). */
export const relativeTo = (path: JsonPointer, prefix: JsonPointer): JsonPointer =>
  path.slice(prefix.length);

export const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const index = (segment: string, length: number) =>
  /^(0|[1-9]\d*)$/.test(segment) && Number(segment) < length ? Number(segment) : -1;

/** The value at the path, or undefined when anything on the way is missing. */
export function getAt(
  root: JsonValue | undefined,
  segments: readonly string[],
): JsonValue | undefined {
  let node: JsonValue | undefined = root;
  for (const segment of segments) {
    if (Array.isArray(node)) {
      const at = index(segment, node.length);
      node = at < 0 ? undefined : node[at];
    } else if (isObject(node)) node = Object.hasOwn(node, segment) ? node[segment] : undefined;
    else return undefined;
  }
  return node;
}

/** A copy with the value at the path replaced; missing objects on the way are created, arrays need existing indices. */
export function setAt(
  root: JsonValue | undefined,
  segments: readonly string[],
  value: JsonValue,
): JsonValue {
  if (!segments.length) return value;
  const [head, ...rest] = segments as [string, ...string[]];
  if (Array.isArray(root)) {
    const at = index(head, root.length);
    if (at < 0) throw new InspectorError('path.unknown', `There is no item ${head}.`);
    const copy = [...root];
    copy[at] = setAt(root[at], rest, value);
    return copy;
  }
  const base = isObject(root) ? root : {};
  return {
    ...base,
    [head]: setAt(Object.hasOwn(base, head) ? base[head] : undefined, rest, value),
  };
}

/** A copy without the value at the path (the property becomes missing); a missing path changes nothing. */
export function removeAt(
  root: JsonValue | undefined,
  segments: readonly string[],
): JsonValue | undefined {
  if (!segments.length) return undefined;
  const [head, ...rest] = segments as [string, ...string[]];
  if (Array.isArray(root)) {
    const at = index(head, root.length);
    if (at < 0) return root;
    if (!rest.length) return root.filter((_, i) => i !== at);
    const copy = [...root];
    copy[at] = removeAt(root[at], rest) ?? null;
    return copy;
  }
  if (!isObject(root) || !Object.hasOwn(root, head)) return root;
  if (!rest.length) {
    const { [head]: _removed, ...others } = root;
    return others;
  }
  const child = removeAt(root[head], rest);
  return child === undefined ? root : { ...root, [head]: child };
}

/** Structural equality of JSON values (key order ignored). */
export function sameJson(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]))
    );
  }
  return false;
}
