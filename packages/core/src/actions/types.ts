import type { NamedValue } from '../name-resolution.js';
import type { ActionStatus } from './state.js';
import type { PresentationType } from '../presentation.js';
import type { RegistrationOptions } from './groups.js';

export type ActionIcon = PresentationType<'icon'>;
/** The returned value becomes `value` of the completed execution result. */
export type ActionHandler<Input = unknown, Result = unknown> = (
  context: ActionContext<Input>,
) => Result | Promise<Result>;

/** Declarative keyboard binding; browser adapters own parsing, scopes and presentation. */
export type ActionShortcut<Input = unknown> = Readonly<{
  keys: string;
  scope?: string;
  allowInInputs?: boolean;
}> &
  (undefined extends Input ? { input?: Input } : { input: Input });

export interface ActionDefinition extends RegistrationOptions {
  /** Prefer namespaced IDs, e.g. "course.save". Unique within one list. */
  id: string;
  title: string;
  description?: string;
  tooltip?: string;
  /**
   * A short status next to the title, such as a count. Renderers show nothing for `undefined`,
   * `''` or `0`. Core never interprets or translates it.
   */
  badge?: string | number;
  shortcut?: ActionShortcut;
  variant?: 'default' | 'destructive';
  resolve?: (input: unknown) => ActionPresentation;
  icon?: ActionIcon;
  href?: string;
  enabled?: boolean;
  /** All referenced actions must be enabled. Missing actions and cycles disable this action. */
  dependsOn?: readonly string[];
  visible?: boolean;
  checked?: boolean;
  value?: unknown;
  /** Cloned for each registration; updated only through the existing snapshot store. */
  initialState?: object;
  state?: unknown;
  execute?: ActionHandler;
  /**
   * Executable and subscribable by ID, but excluded from enumeration such as `useActions()`
   * and group views. Used for helper registrations that must not surface as commands.
   */
  internal?: boolean;
  /** Opaque, immutable host metadata. The core never interprets it. */
  metadata?: unknown;
  /** `exclusive` (default) skips while running; `per-input` tracks each input; `latest` aborts the previous run. */
  concurrency?: 'exclusive' | 'per-input' | 'latest';
  /** Key for `per-input` pending when the input is not a primitive. */
  concurrencyKey?: (input: any) => string;
}

export type ActionPresentation = Partial<
  Pick<
    ActionDefinition,
    | 'title'
    | 'description'
    | 'tooltip'
    | 'badge'
    | 'icon'
    | 'href'
    | 'enabled'
    | 'visible'
    | 'checked'
    | 'value'
    | 'variant'
  >
>;

export type ActionPatch = Partial<Omit<ActionDefinition, 'id'>>;
export type ActionSnapshot = Readonly<
  Omit<ActionDefinition, 'enabled' | 'visible'> & {
    enabled: boolean;
    visible: boolean;
    pending: boolean;
    /** Inputs currently running, by concurrency key; `*` for exclusive actions. */
    pendingKeys: readonly string[];
    status: ActionStatus;
    error?: unknown;
    state: unknown;
  }
>;
export interface ActionContext<Input = unknown> {
  readonly id: string;
  /** Per-invocation input. The handler validates it; it is never stored in action state. */
  readonly input: Input;
  /** Current snapshot of this registration; undefined after removal/replacement. */
  get(): ActionSnapshot | undefined;
  /** Optional host dependency injection, owned by this list (never global). */
  readonly environment: unknown;
  /** Aborts when the registration is disposed or a newer `latest` run supersedes this one. */
  readonly signal: AbortSignal;
  /** Updates only this registration, even if the handler finishes after replacement. */
  update(patch: ActionPatch): boolean;
}
export interface ActionRegistration {
  /** Registration-owned cleanup, including external subscriptions. */
  onDispose(cleanup: () => void): void;
  /** Reads only this registration; undefined after removal or replacement. */
  get(): ActionSnapshot | undefined;
  update(patch: ActionPatch): boolean;
  /** Idempotent. Cannot remove a newer registration of the same ID. */
  unregister(): void;
}
export type ExecutionResult<Value = unknown> =
  | { status: 'completed'; value: Value }
  | {
      status: 'skipped';
      reason:
        | 'missing'
        | 'disabled'
        | 'hidden'
        | 'pending'
        | 'no-handler'
        | 'intercepted'
        | 'cancelled'
        | 'replaced';
    };

/**
 * Registry of known action IDs with their input and result types. Build tooling augments it
 * from discovered definitions; explicit hosts and packages may augment it themselves:
 * `declare module '@bitakit/core' { interface ActionMap { 'users.invite': { input: X; result: Y } } }`
 */
export interface ActionMap {}
/** Augment with `{ strict: true }` to reject action IDs that are not part of ActionMap. */
export interface ActionMapOptions {}
export type KnownActionId = Extract<keyof ActionMap, string>;
/** Known IDs autocomplete; unknown strings stay allowed unless strict mode is enabled. */
export type ActionId = ActionMapOptions extends { strict: true }
  ? KnownActionId
  : KnownActionId | (string & {});
export type ActionInput<Id extends string = string> = Id extends KnownActionId
  ? ActionMap[Id] extends { input: infer Input }
    ? Input
    : unknown
  : NamedValue<ActionMap, Id> extends { input: infer Input }
    ? Input
    : unknown;
export type ActionResult<Id extends string = string> = Id extends KnownActionId
  ? ActionMap[Id] extends { result: infer Result }
    ? Result
    : unknown
  : NamedValue<ActionMap, Id> extends { result: infer Result }
    ? Result
    : unknown;
