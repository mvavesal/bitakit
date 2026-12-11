import {
  InspectorError,
  getAt,
  isObject,
  isUnder,
  joinPointer,
  parsePointer,
  relativeTo,
  removeAt,
  sameJson,
  setAt,
  toPointer,
  type JsonObject,
  type JsonPointer,
  type JsonValue,
} from './json.js';
import type { InspectorDescriptor } from './definitions.js';
import type { InspectorRegistry } from './registry.js';
import { resolveSchema, schemaAt, type ObjectSchema, type ValueSchema } from './schema.js';
import {
  defaultProblems,
  normalize,
  validate,
  type NormalizationNote,
  type ValidationIssue,
} from './validate.js';

export type ObjectRef = {
  kind: string;
  id: string;
  workspaceId: string;
  parentId?: string;
  locale?: string;
};
/** Local draft changes. Collection items are addressed by their stable identity, never by a stored position. */
export type Change =
  | { op: 'set'; path: JsonPointer; value: JsonValue }
  | { op: 'reset'; path: JsonPointer }
  | { op: 'insert'; path: JsonPointer; value: JsonObject; index?: number }
  | { op: 'remove'; path: JsonPointer; id: string }
  | { op: 'move'; path: JsonPointer; id: string; to: number };
/** Where a value comes from: set on the object, the schema/type default, or inherited (the adapter names the source). */
export type ValueOrigin = { kind: 'value' | 'default' | 'inherited'; source?: string };
export type SessionState = 'loading' | 'ready' | 'dirty' | 'saving' | 'error' | 'conflict';

export type ObjectSnapshot = {
  /** The object's values; for a selected child its part of the aggregate draft. */
  values: JsonObject;
  /** A selected child that no longer exists (removed from its collection). */
  missing: boolean;
  /** Local draft revision of the aggregate. */
  revision: number;
  /** Persistence version the draft is based on. */
  baseVersion: string;
  /** Paths that may change (relative); everything else is read-only. A UI hint only: the server checks every write. */
  writablePaths: JsonPointer[];
  readOnlyReasons: Record<JsonPointer, string>;
  origins: Record<JsonPointer, ValueOrigin>;
  issues: ValidationIssue[];
  notes: NormalizationNote[];
  notices: InspectorNotice[];
  /** Asynchronous validators of this revision are still running. */
  validating: boolean;
  state: SessionState;
  dirty: boolean;
  /** The last failure, and whether its outcome is unknown (a request that broke off: reload before going on). */
  message?: string;
  uncertain?: boolean;
};

export type InspectorNotice = { tone: 'neutral' | 'info' | 'warning'; text: string };
export type LoadedObject = {
  values: JsonObject;
  baseVersion: string;
  schema: ObjectSchema;
  writablePaths?: JsonPointer[];
  readOnlyReasons?: Record<JsonPointer, string>;
  origins?: Record<JsonPointer, ValueOrigin>;
  /** The object's own presentation when it depends on the object (e.g. a field's type options); plugins' sections still add. */
  presentation?: InspectorDescriptor;
  /** Short notes shown above the properties (e.g. „entries exist, rules are frozen“). */
  notices?: InspectorNotice[];
};
export type SaveResult =
  | { ok: true; values: JsonObject; baseVersion: string }
  | {
      ok: false;
      reason: 'conflict' | 'invalid' | 'failed';
      issues?: ValidationIssue[];
      message?: string;
    };
/**
 * Connects one domain aggregate with a session: `load` reads a snapshot, `save` maps the normalized draft to the domain's own
 * write (with the expected version) and answers with the server's normalized result. Rendering never loads or saves.
 */
export type InspectorAdapter = {
  kind: string;
  load(ref: ObjectRef, signal: AbortSignal): Promise<LoadedObject> | LoadedObject;
  save?(
    input: { ref: ObjectRef; values: JsonObject; baseVersion: string; changes: Change[] },
    signal: AbortSignal,
  ): Promise<SaveResult>;
  /** Object kinds of collection items and nested objects by path ('/fields'), used to find their presentation. */
  children?: Record<JsonPointer, { kind: string }>;
};
export type InspectorEventName =
  | 'cms-inspector.draft-changed'
  | 'cms-inspector.draft-reset'
  | 'cms-inspector.save-succeeded'
  | 'cms-inspector.save-failed';
/** Notifications after the state changed (never the source of truth). No values, no secrets: subscribers read the session. */
export type InspectorEvent = {
  name: InspectorEventName;
  payload: {
    sessionId: string;
    ref: ObjectRef;
    revision: number;
    paths?: JsonPointer[];
    source: string;
    changeId: string;
    reason?: string;
  };
};
export type ChildTarget =
  | { collection: JsonPointer; id: string; kind?: string }
  | { path: JsonPointer; kind?: string };

/** What the Inspector shows: a session or a selected part of it. All views of one session share its draft. */
export interface InspectableObject {
  readonly session: InspectorSession;
  readonly ref: ObjectRef;
  readonly kind: string;
  readonly parent: InspectableObject | null;
  /** Stable identity of this view (React keys, breadcrumbs). */
  readonly key: string;
  /** The child's place in its parent, for breadcrumbs. */
  readonly locator: ChildTarget | null;
  path(): JsonPointer | null;
  schema(): ValueSchema | undefined;
  /** The presentation the object brings itself (otherwise the registry's for its kind). */
  presentation(): InspectorDescriptor | undefined;
  read(): ObjectSnapshot;
  subscribe(listener: () => void): () => void;
  apply(changes: Change[], source?: string): void;
  selectChild(target: ChildTarget): InspectableObject;
}

type SnapshotCache = {
  tick: number;
  registry: number;
  prefix: JsonPointer | null;
  snapshot: ObjectSnapshot;
};
let sessions = 0;
const changeId = (session: string, revision: number) => `${session}:${revision}`;
const emptySnapshot = (state: SessionState): ObjectSnapshot => ({
  values: {},
  missing: false,
  revision: 0,
  baseVersion: '',
  writablePaths: [],
  readOnlyReasons: {},
  origins: {},
  issues: [],
  notes: [],
  notices: [],
  validating: false,
  state,
  dirty: false,
});

function originsOf(
  schema: ValueSchema,
  value: JsonValue | undefined,
  base: JsonValue | undefined,
  loaded: Record<JsonPointer, ValueOrigin>,
  at: JsonPointer,
  into: Record<JsonPointer, ValueOrigin>,
) {
  if (schema.default !== undefined || loaded[at]) {
    if (value === undefined)
      into[at] = loaded[at]?.kind === 'inherited' ? loaded[at]! : { kind: 'default' };
    else into[at] = loaded[at] && sameJson(value, base) ? loaded[at]! : { kind: 'value' };
  }
  if (schema.type === 'object' && isObject(value))
    for (const [key, child] of Object.entries(schema.properties))
      originsOf(
        child,
        Object.hasOwn(value, key) ? value[key] : undefined,
        isObject(base) && Object.hasOwn(base, key) ? base[key] : undefined,
        loaded,
        `${at}${toPointer([key])}`,
        into,
      );
  else if (schema.type === 'object' && value === undefined)
    for (const [key, child] of Object.entries(schema.properties))
      originsOf(child, undefined, undefined, loaded, `${at}${toPointer([key])}`, into);
  if (schema.type === 'array' && Array.isArray(value))
    value.forEach((item, i) =>
      originsOf(
        schema.items,
        item,
        Array.isArray(base) ? base[i] : undefined,
        loaded,
        `${at}/${i}`,
        into,
      ),
    );
}
const rebase = <T>(record: Record<JsonPointer, T>, prefix: JsonPointer) =>
  Object.fromEntries(
    Object.entries(record)
      .filter(([path]) => isUnder(path, prefix))
      .map(([path, item]) => [relativeTo(path, prefix), item]),
  );

/**
 * One editing session over one domain aggregate: loads through the adapter, keeps the local draft (immediate preview for
 * every subscriber), validates on each change, saves explicitly with the expected version. Selected children are views
 * into the same draft, so switching the selection never loses a change.
 */
export class InspectorSession implements InspectableObject {
  readonly id = `inspector-${++sessions}`;
  readonly session = this;
  readonly parent = null;
  readonly locator = null;
  readonly key: string;
  readonly kind: string;
  private base: JsonObject = {};
  private draft: JsonObject = {};
  private loaded: LoadedObject | null = null;
  private resolved: { version: number; schema: ValueSchema; problems: ValidationIssue[] } | null =
    null;
  private status: SessionState = 'loading';
  private failure: { message?: string; uncertain?: boolean } = {};
  private revision = 0;
  private baseVersion = '';
  private log: Change[] = [];
  private serverIssues: ValidationIssue[] = [];
  private asyncIssues: { revision: number; issues: ValidationIssue[] } | null = null;
  private asyncFor = -1;
  private computed: {
    revision: number;
    registry: number;
    issues: ValidationIssue[];
    notes: NormalizationNote[];
    pending: boolean;
    origins: Record<JsonPointer, ValueOrigin>;
  } | null = null;
  private tick = 0;
  private listeners = new Set<() => void>();
  private eventListeners = new Set<(event: InspectorEvent) => void>();
  private views = new Map<string, ObjectView>();
  private controller = new AbortController();
  private cached: SnapshotCache | null = null;
  readonly ready: Promise<void>;

  constructor(
    readonly adapter: InspectorAdapter,
    readonly ref: ObjectRef,
    readonly registry: InspectorRegistry,
    notify?: (event: InspectorEvent) => void,
  ) {
    this.kind = adapter.kind;
    this.key = `${adapter.kind}:${ref.id}`;
    if (notify) this.eventListeners.add(notify);
    this.ready = this.reload();
  }

  // ---- reading -------------------------------------------------------------------------------------------------------
  path() {
    return '';
  }
  schema(): ValueSchema | undefined {
    return this.resolve()?.schema;
  }
  presentation() {
    return this.loaded?.presentation;
  }
  read(): ObjectSnapshot {
    return this.snapshotAt('', this);
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  /** Every notification of this session (draft changed/reset, save succeeded/failed). */
  onEvent(listener: (event: InspectorEvent) => void) {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }
  get state() {
    return this.status;
  }

  private resolve() {
    if (!this.loaded) return null;
    const version = this.registry.version();
    if (this.resolved?.version === version) return this.resolved;
    const { schema, missingTypes } = resolveSchema(this.loaded.schema, (id) =>
      this.registry.valueType(id),
    );
    const problems: ValidationIssue[] = [
      ...missingTypes.map((item) => ({
        code: 'valueType.missing',
        messageKey: 'inspector.issue.valueType.missing',
        args: { valueType: item.valueType },
        paths: [item.path.replace(/\/\*/g, '')],
        severity: 'error' as const,
        source: 'schema',
      })),
      ...defaultProblems(schema, (id) => this.registry.validator(id)),
    ];
    this.resolved = { version, schema, problems };
    return this.resolved;
  }
  // Validation runs once per draft revision (asynchronous validators start once per revision too); issues of the server,
  // of asynchronous rules and of the schema itself are joined when a snapshot is taken.
  private compute() {
    const resolved = this.resolve();
    if (!resolved) return { issues: [], notes: [], validating: false, origins: {} };
    if (
      !(this.computed?.revision === this.revision && this.computed.registry === resolved.version)
    ) {
      const normalized = normalize(resolved.schema, this.draft);
      const result = validate(resolved.schema, normalized.value, (id) =>
        this.registry.validator(id),
      );
      const revision = this.revision;
      if (result.pending.length && this.asyncFor !== revision) {
        this.asyncFor = revision;
        void Promise.all(result.pending).then((found) => {
          if (this.revision !== revision) return; // a newer draft exists: this answer is stale
          this.asyncIssues = { revision, issues: found.flat() };
          this.bump();
        });
      }
      const origins: Record<JsonPointer, ValueOrigin> = {};
      originsOf(resolved.schema, this.draft, this.base, this.loaded?.origins ?? {}, '', origins);
      this.computed = {
        revision,
        registry: resolved.version,
        notes: normalized.notes,
        origins,
        issues: result.issues,
        pending: result.pending.length > 0,
      };
    }
    const asyncDone = this.asyncIssues?.revision === this.revision;
    return {
      notes: this.computed.notes,
      origins: this.computed.origins,
      issues: [
        ...resolved.problems,
        ...this.computed.issues,
        ...(asyncDone ? this.asyncIssues!.issues : []),
        ...this.serverIssues,
      ],
      validating: this.computed.pending && !asyncDone,
    };
  }
  /** The snapshot of the part at `prefix` (absolute), cached per change so React's useSyncExternalStore stays stable. */
  snapshotAt(prefix: JsonPointer | null, view: InspectorSession | ObjectView): ObjectSnapshot {
    const cache = view === this ? this.cached : (view as ObjectView).cache;
    const registryVersion = this.registry.version();
    if (
      cache &&
      cache.tick === this.tick &&
      cache.registry === registryVersion &&
      cache.prefix === prefix
    )
      return cache.snapshot;
    let snapshot: ObjectSnapshot;
    if (!this.loaded) snapshot = { ...emptySnapshot(this.status), ...this.failure };
    else {
      const computed = this.compute();
      const values = prefix === null ? undefined : getAt(this.draft, parsePointer(prefix));
      const at = prefix ?? '';
      const writable = (this.loaded.writablePaths ?? ['']).flatMap((path) =>
        isUnder(path, at) ? [relativeTo(path, at)] : isUnder(at, path) ? [''] : [],
      );
      snapshot = {
        values: isObject(values) ? values : {},
        missing: prefix === null,
        revision: this.revision,
        baseVersion: this.baseVersion,
        writablePaths: prefix === null ? [] : [...new Set(writable)],
        readOnlyReasons: rebase(this.loaded.readOnlyReasons ?? {}, at),
        origins: rebase(computed.origins, at),
        issues: computed.issues.flatMap((item) => {
          const paths = item.paths
            .filter((path) => isUnder(path, at))
            .map((path) => relativeTo(path, at));
          return paths.length ? [{ ...item, paths }] : [];
        }),
        notes: computed.notes
          .filter((note) => isUnder(note.path, at))
          .map((note) => ({ ...note, path: relativeTo(note.path, at) })),
        notices: prefix === '' ? (this.loaded.notices ?? []) : [],
        validating: computed.validating,
        state: this.status,
        dirty: !sameJson(this.draft, this.base),
        ...this.failure,
      };
    }
    const entry: SnapshotCache = { tick: this.tick, registry: registryVersion, prefix, snapshot };
    if (view === this) this.cached = entry;
    else (view as ObjectView).cache = entry;
    return snapshot;
  }

  // ---- changing ------------------------------------------------------------------------------------------------------
  apply(changes: Change[], source = 'inspector') {
    this.applyAt('', changes, source);
  }

  /** Applies changes relative to `prefix` as one batch and one revision; unknown, unsafe or read-only paths are refused. */
  applyAt(prefix: JsonPointer, changes: Change[], source: string) {
    if (this.status === 'loading' || this.status === 'saving')
      throw new InspectorError('session.busy', 'The object is being loaded or saved.');
    if (this.failure.uncertain)
      throw new InspectorError(
        'session.uncertain',
        'The last save broke off; reload before changing more.',
      );
    const schema = this.resolve()?.schema;
    if (!schema || !this.loaded)
      throw new InspectorError('session.busy', 'The object is not loaded.');
    const writable = this.loaded.writablePaths ?? [''];
    let next: JsonObject = this.draft;
    const paths: JsonPointer[] = [];
    const absolute: Change[] = [];
    for (const change of changes) {
      const path = joinPointer(prefix, change.path);
      const segments = parsePointer(path);
      const node = schemaAt(schema, segments);
      if (!node)
        throw new InspectorError('path.unknown', `The path "${path}" is not part of this object.`);
      for (let depth = 0; depth <= segments.length; depth += 1)
        if (schemaAt(schema, segments.slice(0, depth))?.readOnly)
          throw new InspectorError('path.readonly', `"${path}" is read-only.`);
      if (!writable.some((allowed) => isUnder(path, allowed)))
        throw new InspectorError('path.readonly', `"${path}" may not be changed here.`);
      const current = getAt(next, segments);
      if (change.op === 'set') {
        if (sameJson(current, change.value)) continue;
        next = setAt(next, segments, change.value) as JsonObject;
      } else if (change.op === 'reset') {
        if (current === undefined) continue;
        next = (removeAt(next, segments) ?? {}) as JsonObject;
      } else {
        if (node.type !== 'array')
          throw new InspectorError('path.invalid', `"${path}" is not a collection.`);
        const identity = node.identity ?? 'id';
        const items = Array.isArray(current) ? current : [];
        const position = (id: string) =>
          items.findIndex((item) => isObject(item) && item[identity] === id);
        if (change.op === 'insert') {
          const id = change.value[identity];
          if (typeof id !== 'string' || !id || position(id) >= 0)
            throw new InspectorError('path.invalid', `A new item needs a new "${identity}".`);
          const list = [...items];
          list.splice(
            Math.max(0, Math.min(change.index ?? list.length, list.length)),
            0,
            change.value,
          );
          next = setAt(next, segments, list) as JsonObject;
        } else {
          const from = position(change.id);
          if (from < 0) continue;
          const list = [...items];
          if (change.op === 'remove') list.splice(from, 1);
          else {
            const [item] = list.splice(from, 1);
            list.splice(Math.max(0, Math.min(change.to, list.length)), 0, item!);
            if (sameJson(list, items)) continue;
          }
          next = setAt(next, segments, list) as JsonObject;
        }
      }
      paths.push(path);
      absolute.push({ ...change, path } as Change);
    }
    if (next === this.draft) return;
    this.draft = next;
    this.revision += 1;
    this.log.push(...absolute);
    this.serverIssues = [];
    this.asyncIssues = null;
    if (this.status !== 'conflict') {
      this.status = sameJson(this.draft, this.base) ? 'ready' : 'dirty';
      this.failure = {};
    }
    this.bump();
    this.emit('cms-inspector.draft-changed', { paths, source });
  }

  selectChild(target: ChildTarget): InspectableObject {
    return this.viewFor(this, target);
  }
  viewFor(parent: InspectableObject, target: ChildTarget): ObjectView {
    const key = `${parent.key}|${'collection' in target ? `${target.collection}#${target.id}` : target.path}`;
    let view = this.views.get(key);
    if (!view) {
      const where = 'collection' in target ? target.collection : target.path;
      const kind = target.kind ?? this.adapter.children?.[where]?.kind ?? `${parent.kind}${where}`;
      view = new ObjectView(this, parent, target, kind, key);
      this.views.set(key, view);
    }
    return view;
  }

  // ---- persistence ---------------------------------------------------------------------------------------------------
  /** Loads the persisted snapshot again and drops the draft (also the way out of a conflict or an uncertain save). */
  async reload(): Promise<void> {
    this.status = 'loading';
    this.bump();
    try {
      const pending = this.adapter.load(this.ref, this.controller.signal);
      // A synchronous load (a draft the host already holds) is installed at once, without a loading state in between.
      const loaded = pending instanceof Promise ? await pending : pending;
      this.loaded = loaded;
      this.base = loaded.values;
      this.draft = loaded.values;
      this.baseVersion = loaded.baseVersion;
      this.log = [];
      this.serverIssues = [];
      this.asyncIssues = null;
      this.failure = {};
      this.revision += 1;
      this.status = 'ready';
      this.resolved = null;
      this.bump();
      this.emit('cms-inspector.draft-reset', { source: 'load' });
    } catch (error) {
      this.status = 'error';
      this.failure = { message: error instanceof Error ? error.message : String(error) };
      this.bump();
    }
  }
  /**
   * Bound mode: the host owns the values (e.g. the Designer's draft) and hands in its current state after every change.
   * New host values replace the draft; an unchanged state does nothing, so calling it on every render is cheap. Changes made
   * in the Inspector reach the host through the `cms-inspector.draft-changed` event (source ≠ 'host').
   */
  sync(loaded: LoadedObject) {
    if (
      this.loaded &&
      sameJson(loaded as unknown as JsonValue, this.loaded as unknown as JsonValue)
    )
      return;
    const values = !this.loaded || !sameJson(loaded.values, this.loaded.values);
    const schema =
      !this.loaded ||
      !sameJson(loaded.schema as unknown as JsonValue, this.loaded.schema as unknown as JsonValue);
    this.loaded = loaded;
    this.baseVersion = loaded.baseVersion;
    this.status = 'ready';
    this.failure = {};
    if (schema) this.resolved = null;
    if (values) {
      this.base = loaded.values;
      this.draft = loaded.values;
      this.log = [];
      this.asyncIssues = null;
      this.serverIssues = [];
    }
    this.revision += 1;
    this.bump();
    if (values) this.emit('cms-inspector.draft-reset', { source: 'host' });
  }
  /** Back to the last persisted values (local only). */
  discard() {
    if (this.status === 'saving' || this.status === 'loading' || !this.loaded) return;
    if (sameJson(this.draft, this.base) && this.status !== 'error') return;
    this.draft = this.base;
    this.log = [];
    this.serverIssues = [];
    this.asyncIssues = null;
    this.revision += 1;
    if (this.status !== 'conflict') {
      this.status = 'ready';
      this.failure = {};
    }
    this.bump();
    this.emit('cms-inspector.draft-reset', { source: 'discard' });
  }
  /**
   * Explicit save of the whole aggregate: normalize, validate (waiting for asynchronous rules), then the adapter's write
   * with the expected version. Errors block; a conflict keeps the draft; a broken-off request is "uncertain" (reload).
   */
  async save(): Promise<SaveResult> {
    const schema = this.resolve()?.schema;
    if (!this.adapter.save || !schema || this.status === 'saving' || this.status === 'loading')
      return { ok: false, reason: 'failed', message: 'busy' };
    const normalized = normalize(schema, this.draft);
    const result = validate(schema, normalized.value, (id) => this.registry.validator(id));
    const issues = [
      ...this.resolve()!.problems,
      ...result.issues,
      ...(await Promise.all(result.pending)).flat(),
    ];
    if (issues.some((item) => item.severity === 'error')) {
      this.serverIssues = [];
      this.bump();
      return { ok: false, reason: 'invalid', issues };
    }
    const revision = this.revision;
    this.status = 'saving';
    this.failure = {};
    this.bump();
    let answer: SaveResult;
    try {
      answer = await this.adapter.save(
        {
          ref: this.ref,
          values: normalized.value as JsonObject,
          baseVersion: this.baseVersion,
          changes: [...this.log],
        },
        this.controller.signal,
      );
    } catch (error) {
      this.status = 'error';
      this.failure = {
        message: error instanceof Error ? error.message : String(error),
        uncertain: true,
      };
      this.bump();
      this.emit('cms-inspector.save-failed', { source: 'save', reason: 'uncertain' });
      return { ok: false, reason: 'failed', message: this.failure.message };
    }
    if (answer.ok) {
      this.base = answer.values;
      this.draft = answer.values;
      this.baseVersion = answer.baseVersion;
      this.log = [];
      this.revision = Math.max(this.revision, revision) + 1;
      this.status = 'ready';
      this.serverIssues = [];
      this.asyncIssues = null;
      this.bump();
      this.emit('cms-inspector.save-succeeded', { source: 'save' });
    } else {
      this.status = answer.reason === 'conflict' ? 'conflict' : 'error';
      this.serverIssues = answer.issues ?? [];
      this.failure = answer.message ? { message: answer.message } : {};
      this.bump();
      this.emit('cms-inspector.save-failed', { source: 'save', reason: answer.reason });
    }
    return answer;
  }
  dispose() {
    this.controller.abort();
    this.listeners.clear();
    this.eventListeners.clear();
  }

  // ---- notifications -------------------------------------------------------------------------------------------------
  private bump() {
    this.tick += 1;
    for (const listener of [...this.listeners]) listener();
  }
  private emit(
    name: InspectorEventName,
    extra: { paths?: JsonPointer[]; source: string; reason?: string },
  ) {
    const event: InspectorEvent = {
      name,
      payload: {
        sessionId: this.id,
        ref: this.ref,
        revision: this.revision,
        changeId: changeId(this.id, this.revision),
        ...extra,
      },
    };
    for (const listener of [...this.eventListeners]) {
      try {
        listener(event);
      } catch {
        /* a subscriber never breaks the session */
      }
    }
  }
  /** Absolute path of a child target below `parentPath`, or null when the item is gone. */
  locate(parentPath: JsonPointer | null, target: ChildTarget): JsonPointer | null {
    if (parentPath === null) return null;
    if ('path' in target) return joinPointer(parentPath, target.path);
    const collection = joinPointer(parentPath, target.collection);
    const items = getAt(this.draft, parsePointer(collection));
    const node = schemaAt(this.resolve()?.schema, parsePointer(collection));
    const identity = node?.type === 'array' ? (node.identity ?? 'id') : 'id';
    const at = Array.isArray(items)
      ? items.findIndex((item) => isObject(item) && item[identity] === target.id)
      : -1;
    return at < 0 ? null : `${collection}/${at}`;
  }
}

/** A selected part of a session: a collection item (by identity) or a nested object (by path). */
export class ObjectView implements InspectableObject {
  cache: SnapshotCache | null = null;
  constructor(
    readonly session: InspectorSession,
    readonly parent: InspectableObject,
    readonly locator: ChildTarget,
    readonly kind: string,
    readonly key: string,
  ) {}
  get ref() {
    return this.session.ref;
  }
  path() {
    return this.session.locate(this.parent.path(), this.locator);
  }
  schema() {
    const path = this.path();
    return path === null ? undefined : schemaAt(this.session.schema(), parsePointer(path));
  }
  presentation() {
    return undefined;
  }
  read() {
    return this.session.snapshotAt(this.path(), this);
  }
  subscribe(listener: () => void) {
    return this.session.subscribe(listener);
  }
  apply(changes: Change[], source = 'inspector') {
    const path = this.path();
    if (path === null)
      throw new InspectorError('path.unknown', 'The selected item no longer exists.');
    this.session.applyAt(path, changes, source);
  }
  selectChild(target: ChildTarget): InspectableObject {
    return this.session.viewFor(this, target);
  }
}

/** Creates a session and starts loading (`session.ready` resolves when the first snapshot is in). */
export function createInspectorSession(options: {
  adapter: InspectorAdapter;
  ref: ObjectRef;
  registry: InspectorRegistry;
  notify?: (event: InspectorEvent) => void;
}) {
  return new InspectorSession(options.adapter, options.ref, options.registry, options.notify);
}
