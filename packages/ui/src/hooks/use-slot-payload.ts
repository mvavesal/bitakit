'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { validate, validateSync, type InputSchema } from '@bitakit/core';
import { shallowEqual } from '../utils/merge-props.js';

/** Schemas that answered with a promise once: they are not asked while rendering again. */
const answersLater = new WeakSet<object>();

/** Validation belongs to this outlet occurrence, never to the shared attachment. */
export function useSlotPayload(schema: InputSchema<any> | undefined, payload: unknown) {
  const stable = useRef(payload);
  // Only containers with ordinary enumerable fields use shallow stabilization.
  const plain = (value: unknown) =>
    !!value &&
    typeof value === 'object' &&
    (Array.isArray(value) ||
      Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
  const same =
    Object.is(stable.current, payload) ||
    (plain(stable.current) && plain(payload) && shallowEqual(stable.current, payload));
  if (!same) stable.current = payload;
  const source = stable.current;
  // A schema that answers at once is asked while rendering, so the outlet has its checked payload
  // in the same render: at its first one and whenever the payload changes. Waiting for the effect
  // below left the outlet without a payload for a moment each time, which unmounted its
  // contributions (their own state went, the fallback flashed) and mounted them again.
  const direct = useMemo(() => {
    if (!schema || answersLater.has(schema)) return undefined;
    const answer = validateSync(schema, source);
    if (!answer) answersLater.add(schema);
    return answer;
  }, [schema, source]);
  const [result, setResult] = useState<{
    schema: InputSchema<any>;
    source: unknown;
    value?: unknown;
    error?: Error;
  }>();
  useEffect(() => {
    if (!schema || direct) return;
    let active = true;
    void validate(schema, source).then(
      (value) => {
        if (active) setResult({ schema, source, value });
      },
      (cause) => {
        if (active)
          setResult({
            schema,
            source,
            error: cause instanceof Error ? cause : new Error(String(cause)),
          });
      },
    );
    return () => {
      active = false;
    };
  }, [schema, source, direct]);
  if (!schema) return { pending: false, value: payload, error: undefined };
  if (direct)
    return direct.ok
      ? { pending: false, value: direct.value, error: undefined }
      : { pending: false, value: undefined, error: direct.error };
  if (result?.schema !== schema || !Object.is(result.source, source))
    return { pending: true, value: undefined, error: undefined };
  return { pending: false, value: result.value, error: result.error };
}
