'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  createInspectorRegistry,
  type EditorBindings,
  type InspectorRegistry,
} from '../core/registry.js';
import type { JsonObject, JsonPointer } from '../core/json.js';
import type { ComponentType } from 'react';
import type { PropertyToolContext } from '../core/assist.js';
import type { OpenInspectors } from '../core/open.js';
import {
  createInspectorSession,
  type InspectableObject,
  type InspectorAdapter,
  type InspectorEvent,
  type LoadedObject,
  type ObjectRef,
  type ObjectSnapshot,
} from '../core/session.js';
import { builtInEditors } from './editors.js';
import { plainKit, type InspectorKit } from './kit.js';
import { inspectorSay, type InspectorSay } from './texts.js';

type InspectorContextValue = {
  registry: InspectorRegistry;
  kit: InspectorKit;
  bindings: EditorBindings;
  say: InspectorSay;
  locale: string;
  host?: InspectorSay;
  /** Where every Inspector below reports the object it shows (core/open.ts); absent = nobody listens. */
  open?: OpenInspectors;
  /** The host's tools for one property (small icon buttons beside its label, shown on hover or focus); absent = none. */
  propertyTools?: ComponentType<PropertyToolContext>;
};
const InspectorContext = createContext<InspectorContextValue | null>(null);

/** A registry with the Inspector's own editors, for hosts without BitaKit (the BitaKit plugin creates its own). */
export const createDefaultInspectorRegistry = () =>
  createInspectorRegistry({ editors: builtInEditors });
let fallbackRegistry: InspectorRegistry | null = null;

/**
 * Configures every Inspector below: the registry (installed editors, descriptors, validators …), the host's building blocks,
 * editor bindings (the application's choice per editor role), the UI language and the host's translation of label keys.
 * Nested providers inherit and override; bindings merge. A null open registry or property toolbar explicitly detaches it.
 */
export function InspectorProvider({
  registry,
  kit,
  bindings,
  translate,
  locale,
  open,
  propertyTools,
  children,
}: {
  registry?: InspectorRegistry;
  kit?: InspectorKit;
  bindings?: EditorBindings;
  translate?: InspectorSay;
  locale?: string;
  open?: OpenInspectors | null;
  propertyTools?: ComponentType<PropertyToolContext> | null;
  children: ReactNode;
}) {
  const parent = useContext(InspectorContext);
  const value = useMemo((): InspectorContextValue => {
    const language = locale ?? parent?.locale ?? 'en';
    const host = translate ?? parent?.host;
    return {
      registry:
        registry ?? parent?.registry ?? (fallbackRegistry ??= createDefaultInspectorRegistry()),
      kit: kit ?? parent?.kit ?? plainKit,
      bindings: { ...parent?.bindings, ...bindings },
      locale: language,
      host,
      say: inspectorSay(language, host),
      open: open === undefined ? parent?.open : (open ?? undefined),
      propertyTools:
        propertyTools === undefined ? parent?.propertyTools : (propertyTools ?? undefined),
    };
  }, [registry, kit, bindings, translate, locale, open, propertyTools, parent]);
  return <InspectorContext.Provider value={value}>{children}</InspectorContext.Provider>;
}

export function useInspectorContext(): InspectorContextValue {
  const context = useContext(InspectorContext);
  const registry = context?.registry ?? (fallbackRegistry ??= createDefaultInspectorRegistry());
  // Re-render when plugins add or remove contributions.
  useSyncExternalStore(
    useCallback((listener) => registry.subscribe(listener), [registry]),
    registry.version,
    registry.version,
  );
  return (
    context ?? { registry, kit: plainKit, bindings: {}, locale: 'de', say: inspectorSay('de') }
  );
}

/** The current snapshot of an object (or selected part), re-rendering on every draft change. Preview and Inspector share it. */
export function useInspectorSnapshot(object: InspectableObject): ObjectSnapshot {
  const subscribe = useCallback((listener: () => void) => object.subscribe(listener), [object]);
  const read = useCallback(() => object.read(), [object]);
  return useSyncExternalStore(subscribe, read, read);
}

/** A session for one aggregate with the surrounding registry, created once per adapter and object id. */
export function useInspectorSession(
  adapter: InspectorAdapter,
  ref: ObjectRef,
  notify?: (event: InspectorEvent) => void,
) {
  const { registry } = useInspectorContext();
  const [state, setState] = useState(() => ({
    key: `${adapter.kind}:${ref.id}`,
    adapter,
    registry,
    session: createInspectorSession({ adapter, ref, registry, notify }),
  }));
  const key = `${adapter.kind}:${ref.id}`;
  if (state.key !== key || state.adapter !== adapter || state.registry !== registry) {
    const next = {
      key,
      adapter,
      registry,
      session: createInspectorSession({ adapter, ref, registry, notify }),
    };
    setState(next);
    return next.session;
  }
  return state.session;
}

/**
 * An Inspector over values the host owns (bound mode), e.g. the Designer's draft: the host passes its current values, schema
 * and presentation on every render; every change made in the Inspector reaches `onChange` at once with the new values and
 * the changed paths. The host decides what to take (it may refuse a value, e.g. an invalid technical name) and saves itself.
 * `ref` with the object's own stable id (a block, a field, a section) makes it one object among others of its kind: another id
 * is another session, so whoever reads the open Inspectors (the assistant) never mistakes one block for the next.
 */
export function useBoundInspector({
  kind,
  ref,
  onChange,
  ...state
}: Omit<LoadedObject, 'baseVersion'> & {
  kind: string;
  ref?: ObjectRef;
  onChange(values: JsonObject, paths: JsonPointer[]): void;
}) {
  const { registry } = useInspectorContext();
  const loaded: LoadedObject = { ...state, baseVersion: '' };
  const latest = useRef(loaded);
  latest.current = loaded;
  const handler = useRef(onChange);
  handler.current = onChange;
  const identity = `${kind}:${ref?.id ?? kind}`;
  const create = () =>
    createInspectorSession({
      adapter: { kind, load: () => latest.current },
      ref: ref ?? { kind, id: kind, workspaceId: '' },
      registry,
    });
  const [held, setHeld] = useState(() => ({ identity, session: create() }));
  let session = held.session;
  if (held.identity !== identity) {
    session = create();
    setHeld({ identity, session });
  }
  useEffect(
    () =>
      session.onEvent((event) => {
        if (event.name === 'cms-inspector.draft-changed' && event.payload.source !== 'host')
          handler.current(session.read().values, event.payload.paths ?? []);
      }),
    [session],
  );
  useLayoutEffect(() => {
    session.sync(latest.current);
  });
  return session;
}
