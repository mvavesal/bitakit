'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { observeRuntimeInventory } from '@bitakit/core';
import { useBitaKit } from '../providers/foundation-context.js';

/**
 * Shared read-only diagnostics; execution and service subscriptions retain their existing APIs.
 * `live` is `null` during server rendering and hydration: the server never starts the runtime,
 * and a lazily hydrated route may hydrate after the client started it, so both read the static
 * inventory only. The live state follows right after hydration.
 *
 * Pass `{ live: false }` where only the declarations are needed, such as which plugins and
 * packages the app has: `live` then stays `null` and the snapshot changes only when plugins are
 * added, removed or switched. The reader then neither builds the inventory again nor asks for a
 * render on every change while the app starts and runs.
 */
export function useRuntimeInventory(options: { live?: boolean } = {}) {
  const { runtime } = useBitaKit();
  const live = options.live !== false;
  const source = useMemo(() => observeRuntimeInventory(runtime, { live }), [runtime, live]);
  const initial = useMemo(() => {
    const snapshot = Object.freeze({ ...source.get(), live: null });
    return () => snapshot;
  }, [source]);
  return useSyncExternalStore(source.subscribe, source.get, initial);
}
