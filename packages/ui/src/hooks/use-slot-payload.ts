'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { validate, validateSync, type InputSchema } from '@bitakit/core';
import { shallowEqual } from '../utils/merge-props.js';

/** Schemas that answered with a promise once: they are not asked while rendering again. */
const answersLater = new WeakSet<object>();
const never = () => () => {};
const inBrowser = () => true;
const onServer = () => false;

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
  // False while the server renders and in the render that hydrates its HTML, true in every other
  // render. Nothing is checked there, as before: the server sends the outlet's fallback, and a
  // payload that is complete only in the browser (the signed-in person, a loaded setting) fails
  // no server render. React renders again right after hydration. An outlet without a schema
  // checks nothing, so it reads true everywhere and this adds no render to its hydration.
  const browser = useSyncExternalStore(never, inBrowser, schema ? onServer : inBrowser);
  // A schema that answers at once is asked while rendering, so the outlet has a payload that
  // passes in the same render: at its first one in the browser and whenever the payload changes.
  // Waiting for the effect below left the outlet without a payload for a moment each time, which
  // unmounted its contributions (their own state went, the fallback flashed) and mounted them
  // again.
  const direct = useMemo(() => {
    if (!browser || !schema || answersLater.has(schema)) return undefined;
    const answer = validateSync(schema, source);
    if (!answer) answersLater.add(schema);
    return answer;
  }, [browser, schema, source]);
  const [result, setResult] = useState<{
    schema: InputSchema<any>;
    source: unknown;
    value?: unknown;
    error?: Error;
    /** The check while rendering that found this failure; none when the schema answered later. */
    check?: object;
  }>();
  useEffect(() => {
    if (!browser || !schema || direct?.ok) return;
    // A payload that failed while rendering is reported from here, one commit later: two
    // microtasks after the effect, which is when the awaited check used to answer. An outlet whose
    // payload is completed by an effect of the same render, also through a promise that has
    // already resolved (the signed-in person from a cache, a measured size), shows its fallback
    // until then and never the failure. Reported at once, the failure was drawn before such a
    // promise's callback could run whenever React had other work to do right away.
    if (direct) {
      let live = true;
      void Promise.resolve()
        .then(() => {})
        .then(() => {
          if (live) setResult({ schema, source, error: direct.error, check: direct });
        });
      return () => {
        live = false;
      };
    }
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
  }, [browser, schema, source, direct]);
  if (!schema) return { pending: false, value: payload, error: undefined };
  if (direct?.ok) return { pending: false, value: direct.value, error: undefined };
  // A failure found while rendering counts only for the check that found it. A payload that
  // passes stores nothing, so the failure of an earlier payload is still kept when the very same
  // value comes back (`undefined` again, one reused object): it is pending and reported anew, as
  // the first time, and an effect of that render may complete it again.
  if (result?.schema !== schema || !Object.is(result.source, source) || result.check !== direct)
    return { pending: true, value: undefined, error: undefined };
  return { pending: false, value: result.value, error: result.error };
}
