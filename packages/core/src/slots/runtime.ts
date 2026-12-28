import { resolveKey } from '../name-resolution.js';
import type { ActionList } from '../actions/core.js';
import { registeredActionNames } from '../actions/action-list.js';
import type { PluginScope } from '../scope.js';
import { BitaKitStartupError } from '../startup-error.js';
import { createStore, type Store } from '../store.js';
import { validate } from '../schema.js';
import { contributionSource } from '../contribution-origin.js';
import {
  lifecycleEntry,
  notifyLifecycleObserver,
  type LifecycleSnapshot,
  type LifecycleState,
} from '../lifecycle/state.js';
import type { OwnedSlotDefinition } from './define.js';
import type {
  ScopedSlots,
  SlotAttachment,
  SlotAttachmentSnapshot,
  SlotAvailability,
  SlotContent,
  SlotContribution,
  SlotItem,
  SlotReader,
  SlotSnapshot,
} from './types.js';

export class SlotError extends BitaKitStartupError {
  constructor(
    readonly code:
      | 'unknown-slot'
      | 'unavailable-slot'
      | 'invalid-contribution'
      | 'conflict'
      | 'detached',
    readonly slot: string,
    plugin: string,
    message: string,
    source?: string,
    app = false,
  ) {
    super(`Slot "${slot}": ${message}`, plugin, { source, app });
  }
}
/** The lifecycle facts every attachment's and every slot's state is computed from. */
type Readiness = Pick<LifecycleSnapshot, 'plugins' | 'cleanup' | 'generation'>;
type Entry = {
  definition: OwnedSlotDefinition;
  store: Store<SlotSnapshot>;
  /** This slot's attachments, in the order they were made. */
  attachments: Set<Attachment>;
  /** Its owner, or what one of its attachments shows, has changed since its snapshot. */
  due: boolean;
};
type Attachment = {
  slot: string;
  plugin: string;
  id: string;
  key?: string;
  order: number;
  content: SlotContent & { when?: import('./types.js').SlotPredicate };
  valid: boolean;
  store: Store<SlotAttachmentSnapshot>;
  item?: SlotItem;
  /** It is new, or something its state is computed from has changed since that state. */
  due: boolean;
  /** The Action list its state was read from; `undefined` while its state does not follow an Action. */
  actions?: unknown;
  /** The registered Action names that lookup resolved its `actionId` against. */
  names?: unknown;
  dispose(): void;
  resolve(): void;
  reject(error: unknown): void;
  listeners: Set<() => void>;
};
const empty = Object.freeze([]) as readonly SlotItem[];

/** One attachment owner for the runtime. Plugin readiness is read from the existing lifecycle. */
export class SlotRuntime {
  private entries = new Map<string, Entry>();
  private attachments = new Set<Attachment>();
  private serial = 0;
  private flushing = false;
  private dirty = false;
  private actionRelease?: () => void;
  /** Attachments by the plugin that made them. */
  private contributed = new Map<string, Set<Attachment>>();
  /** The lifecycle facts the `due` marks were last set against. */
  private readiness?: Readiness;
  readonly reader: SlotReader;
  constructor(
    definitions: readonly OwnedSlotDefinition[],
    private lifecycle: LifecycleState,
    private actions: ActionList,
    private publish: (snapshot: SlotSnapshot) => void,
    private report: (error: unknown) => void,
    private appId = 'app',
  ) {
    for (const definition of definitions) this.entries.set(definition.id, this.declare(definition));
    this.reader = Object.freeze({
      has: (name: string) => this.entries.has(resolveKey(name, this.entries)),
      get: (name: string) => this.entry(name).store.get(),
      subscribe: (name: string, listener: (snapshot: SlotSnapshot) => void) =>
        this.listen(this.entry(name).store, listener),
      watch: (name: string, listener: (snapshot: SlotSnapshot) => void) =>
        this.listen(this.entry(name).store, listener, true),
    });
    lifecycle.subscribe(() => this.refresh());
  }
  private declare(definition: OwnedSlotDefinition): Entry {
    return {
      definition,
      store: createStore<SlotSnapshot>(
        Object.freeze({
          id: definition.id,
          plugin: definition.plugin,
          generation: 0,
          phase: 'idle',
          items: empty,
        }),
      ),
      attachments: new Set(),
      due: true,
    };
  }
  /** `source` names the contributing file when an unknown target comes from an attachment. */
  private entry(name: string, plugin = this.appId, source?: string) {
    const entry = this.entries.get(resolveKey(name, this.entries));
    if (!entry)
      throw new SlotError(
        'unknown-slot',
        name,
        plugin,
        'no owning definition exists. Install and enable the plugin that declares it (in tests, pass that plugin to mountPlugin).',
        source,
        plugin === this.appId,
      );
    return entry;
  }
  /** Active contributors become dependents when their target declaration is removed. */
  contributorsTo(owners: ReadonlySet<string>): readonly string[] {
    return [
      ...new Set(
        [...this.attachments]
          .filter((attachment) => owners.has(this.entry(attachment.slot).definition.plugin))
          .map((attachment) => attachment.plugin),
      ),
    ];
  }

  /** Add/remove owned declarations only after the affected scopes have stopped. */
  replace(definitions: readonly OwnedSlotDefinition[]) {
    const names = new Set(definitions.map((definition) => definition.id));
    for (const name of this.entries.keys())
      if (!names.has(name)) {
        for (const attachment of [...this.attachments])
          if (attachment.slot === name) attachment.dispose();
        this.entries.delete(name);
      }
    const added = new Map<string, Entry>();
    for (const definition of definitions) {
      const current = this.entries.get(definition.id);
      if (current) current.definition = definition;
      else {
        const entry = this.declare(definition);
        this.entries.set(definition.id, entry);
        added.set(definition.id, entry);
      }
    }
    // An attachment made while its slot's other attachments were being disposed above outlives
    // that declaration; a slot declared again under the same name takes it up, in its order.
    if (added.size)
      for (const record of this.attachments) added.get(record.slot)?.attachments.add(record);
    // A declaration may have a new owner, so every state is computed again. Marked here, not on
    // the next refresh: a refresh that is running goes on with these declarations.
    for (const record of this.attachments) record.due = true;
    for (const entry of this.entries.values()) entry.due = true;
  }
  /**
   * Marks what a lifecycle change can have changed. A plugin's entry is a new object whenever it
   * changes, so only the slots that plugin owns and the attachments it made or receives are
   * marked; a new generation or cleanup state concerns everything.
   */
  private mark(state: LifecycleSnapshot) {
    const seen = this.readiness;
    if (
      seen &&
      seen.plugins === state.plugins &&
      seen.cleanup === state.cleanup &&
      seen.generation === state.generation
    )
      return;
    this.readiness = {
      plugins: state.plugins,
      cleanup: state.cleanup,
      generation: state.generation,
    };
    if (!seen || seen.cleanup !== state.cleanup || seen.generation !== state.generation) {
      for (const record of this.attachments) record.due = true;
      for (const entry of this.entries.values()) entry.due = true;
      return;
    }
    const changed = new Set<string>();
    const length = Math.max(seen.plugins.length, state.plugins.length);
    for (let position = 0; position < length; position++) {
      const before = seen.plugins[position];
      const after = state.plugins[position];
      if (before === after) continue;
      if (before) changed.add(before.id);
      if (after) changed.add(after.id);
    }
    for (const plugin of changed)
      for (const record of this.contributed.get(plugin) ?? []) record.due = true;
    for (const entry of this.entries.values())
      if (changed.has(entry.definition.plugin)) {
        entry.due = true;
        for (const record of entry.attachments) record.due = true;
      }
  }
  /** A placement shows a registered, public Action. */
  private shown(actionId: string) {
    const action = this.actions.get(actionId);
    return !!action && !action.internal;
  }
  /** Takes an attachment out; false when it was already gone. */
  private remove(record: Attachment) {
    if (!this.attachments.delete(record)) return false;
    this.contributed.get(record.plugin)?.delete(record);
    const entry = this.entries.get(record.slot);
    if (entry) {
      entry.attachments.delete(record);
      entry.due = true;
    }
    return true;
  }
  private listen<T>(
    store: Store<T>,
    listener: (state: T) => void,
    immediate = false,
    owned?: Set<() => void>,
  ) {
    const call = (value: T) => notifyLifecycleObserver(() => listener(value), this.report);
    const unsubscribe = store.subscribe(call);
    const off = () => {
      unsubscribe();
      owned?.delete(off);
    };
    owned?.add(off);
    if (immediate) call(store.get());
    return off;
  }
  bind(scope: PluginScope, plugin: string): ScopedSlots {
    const observe = (name: string, listener: (state: SlotSnapshot) => void, immediate: boolean) => {
      const entry = this.entry(name, plugin);
      let off = () => {};
      const release = scope.onClose(() => off());
      off = this.listen(entry.store, listener);
      const dispose = () => {
        off();
        release();
      };
      if (immediate) notifyLifecycleObserver(() => listener(entry.store.get()), this.report);
      return dispose;
    };
    return Object.freeze({
      ...this.reader,
      subscribe: (name, listener) => observe(name, listener, false),
      watch: (name, listener) => observe(name, listener, true),
      attach: (contribution, options) => {
        const slot = (contribution as { slot?: unknown } | undefined)?.slot;
        if (typeof slot !== 'string')
          throw new TypeError(
            'slots.attach expects one contribution with its target: attach({ slot: "name", component | data | actionId }).',
          );
        // The same object is attached, so its recorded source still names the contributing file.
        return this.attach(
          scope,
          plugin,
          slot,
          contribution as SlotContribution,
          options?.availability ?? 'require',
        );
      },
    });
  }
  private attach(
    scope: PluginScope,
    plugin: string,
    name: string,
    contribution: SlotContribution,
    availability: SlotAvailability,
  ): SlotAttachment {
    const entry = this.entry(name, plugin, contributionSource(contribution));
    const { definition } = entry;
    name = definition.id;
    const source = contributionSource(contribution) ?? contributionSource(definition);
    const error = (code: SlotError['code'], message: string) =>
      new SlotError(code, name, plugin, message, source, plugin === this.appId);
    if (availability !== 'require' && availability !== 'wait')
      throw error('invalid-contribution', 'availability must be require or wait.');
    if (
      availability === 'require' &&
      this.phase(definition.plugin, this.lifecycle.get()) !== 'ready'
    )
      throw error(
        'unavailable-slot',
        `owner "${definition.plugin}" is not ready; use availability: 'wait' to attach later.`,
      );
    const kind = definition.accepts === 'actions' ? 'actionId' : definition.accepts;
    if (
      !Object.hasOwn(contribution, kind) ||
      ['component', 'data', 'actionId'].some(
        (key) => key !== kind && Object.hasOwn(contribution, key),
      )
    )
      throw error('invalid-contribution', `the contract accepts ${definition.accepts}.`);
    if (kind === 'actionId' && !this.shown(contribution.actionId!))
      throw error('invalid-contribution', 'actionId must reference an existing public Action.');
    if (
      definition.policy === 'keyed' &&
      (typeof contribution.key !== 'string' || !contribution.key)
    )
      throw error('invalid-contribution', 'a keyed slot requires a non-empty key.');
    const id = `${plugin}:${contribution.id ?? ++this.serial}`;
    // A single slot collects candidates from several contributors; outlets select one.
    for (const current of entry.attachments)
      if (
        current.id === id ||
        (definition.policy === 'single' &&
          current.plugin === plugin &&
          current.key === contribution.key) ||
        (definition.policy === 'keyed' && current.key === contribution.key)
      )
        throw error(
          'conflict',
          `contribution "${id}" conflicts with "${current.id}"; remove it explicitly first.`,
        );
    let resolve!: () => void, reject!: (error: unknown) => void;
    const ready = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    void ready.catch(() => {});
    const record: Attachment = {
      slot: name,
      plugin,
      id,
      key: contribution.key,
      order: contribution.order ?? 0,
      content: {
        ...(kind === 'actionId'
          ? { actionId: contribution.actionId!, input: contribution.input }
          : kind === 'component'
            ? { component: contribution.component! }
            : { data: contribution.data }),
        when: contribution.when,
      },
      valid: kind !== 'data',
      due: true,
      listeners: new Set(),
      resolve,
      reject,
      store: createStore<SlotAttachmentSnapshot>(
        Object.freeze({
          id,
          slot: name,
          plugin,
          generation: this.lifecycle.get().generation,
          phase: 'pending',
        }),
      ),
      dispose: () => {},
    };
    // Register cleanup before exposing any event: a callback may stop its own scope.
    const release = scope.onClose(() => record.dispose());
    record.dispose = () => {
      if (!this.remove(record)) return;
      release();
      record.store.set(
        Object.freeze({ ...record.store.get(), phase: 'detached', reason: undefined }),
      );
      for (const off of record.listeners) off();
      reject(error('detached', 'contributor detached before attachment completed.'));
      this.refresh();
    };
    this.attachments.add(record);
    entry.attachments.add(record);
    let contributed = this.contributed.get(plugin);
    if (!contributed) this.contributed.set(plugin, (contributed = new Set()));
    contributed.add(record);
    if (!this.actionRelease) this.actionRelease = this.actions.subscribe(() => this.refresh());
    this.refresh();
    if (kind === 'data') {
      void validate(definition.schema!, contribution.data).then(
        (data) => {
          if (!this.attachments.has(record)) return;
          record.content = { data };
          record.valid = true;
          record.due = true;
          this.refresh();
        },
        (cause) => {
          if (!this.remove(record)) return;
          release();
          const failure = error(
            'invalid-contribution',
            cause instanceof Error ? cause.message : String(cause),
          );
          record.store.set(
            Object.freeze({
              ...record.store.get(),
              phase: 'failed',
              reason: undefined,
              failure: Object.freeze({ message: failure.message, plugin, source }),
            }),
          );
          for (const off of record.listeners) off();
          reject(failure);
          this.refresh();
        },
      );
    }
    return Object.freeze({
      get: record.store.get,
      subscribe: (listener) =>
        this.attachments.has(record)
          ? this.listen(record.store, listener, false, record.listeners)
          : () => {},
      watch: (listener) => {
        if (this.attachments.has(record))
          return this.listen(record.store, listener, true, record.listeners);
        notifyLifecycleObserver(() => listener(record.store.get()), this.report);
        return () => {};
      },
      ready,
      dispose: record.dispose,
    });
  }
  private phase(plugin: string, state: LifecycleSnapshot) {
    const owner = lifecycleEntry(state.plugins, plugin);
    if (!owner) return 'blocked';
    if (state.cleanup === 'pending') return 'stopping';
    return owner.phase;
  }
  private refresh() {
    this.dirty = true;
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.dirty) {
        this.dirty = false;
        const state = this.lifecycle.get();
        this.mark(state);
        const actions = this.actions.getState();
        // An Action that is being removed loses its name before the list's state changes, and its
        // cleanups can end up here in between: a lookup is still good only while both are the same.
        const names = registeredActionNames(this.actions);
        // The set is read as it is: whatever adds or removes an attachment sets `dirty`, and
        // the loop is left before it takes another step.
        for (const record of this.attachments) {
          // Nothing its state is computed from has changed since that state.
          if (
            !record.due &&
            (record.actions === undefined || (record.actions === actions && record.names === names))
          )
            continue;
          const entry = this.entries.get(record.slot)!;
          const reason = !record.valid
            ? 'validating'
            : this.phase(entry.definition.plugin, state) !== 'ready'
              ? 'owner-unavailable'
              : this.phase(record.plugin, state) !== 'ready'
                ? 'contributor-unavailable'
                : 'actionId' in record.content && !this.shown(record.content.actionId!)
                  ? 'action-unavailable'
                  : undefined;
          const phase = reason ? 'pending' : 'attached';
          // Cleared before observers run: a change they make marks the attachment again.
          record.due = false;
          const previous = record.store.get();
          if (
            previous.phase !== phase ||
            previous.reason !== reason ||
            previous.generation !== state.generation
          ) {
            record.item =
              phase === 'attached'
                ? Object.freeze({
                    ...record.content,
                    id: record.id,
                    plugin: record.plugin,
                    key: record.key,
                    order: record.order,
                    generation: state.generation,
                  })
                : undefined;
            entry.due = true;
            record.store.set(
              Object.freeze({ ...previous, phase, reason, generation: state.generation }),
            );
          }
          // An observer may change readiness or close a scope. Do not resolve or advance
          // another attachment using the lifecycle snapshot captured before that callback.
          if (this.dirty) {
            // The next pass looks at this attachment again and completes it.
            record.due = true;
            break;
          }
          if (phase === 'attached' && this.attachments.has(record)) record.resolve();
          // Only a state that got as far as its Action is computed again when the Actions change.
          const follows =
            'actionId' in record.content && (!reason || reason === 'action-unavailable');
          record.actions = follows ? actions : undefined;
          record.names = follows ? names : undefined;
        }
        // Use the current lifecycle after reentrant observers; the next pass completes updates.
        if (this.dirty) continue;
        for (const entry of this.entries.values()) {
          if (!entry.due) continue;
          const phase = this.phase(entry.definition.plugin, state);
          const failure = lifecycleEntry(state.plugins, entry.definition.plugin)?.failure;
          const items: SlotItem[] = [];
          for (const record of entry.attachments) if (record.item) items.push(record.item);
          items.sort((a, b) => a.order - b.order);
          // Cleared before observers run: a change they make marks the slot again.
          entry.due = false;
          const previous = entry.store.get();
          if (
            previous.phase === phase &&
            previous.generation === state.generation &&
            previous.failure === failure &&
            previous.items.length === items.length &&
            previous.items.every((item, index) => item === items[index])
          )
            continue;
          const next = Object.freeze({
            ...previous,
            phase,
            failure,
            generation: state.generation,
            items: items.length ? Object.freeze(items) : empty,
          });
          entry.store.set(next);
          if (!this.dirty && entry.store.get() === next)
            notifyLifecycleObserver(() => this.publish(next), this.report);
          if (this.dirty) break;
        }
      }
    } finally {
      this.flushing = false;
    }
    if (!this.attachments.size) {
      this.actionRelease?.();
      this.actionRelease = undefined;
    }
  }
}

declare module '../events/types.js' {
  interface EventMap {
    'runtime.slot': SlotSnapshot;
  }
}
