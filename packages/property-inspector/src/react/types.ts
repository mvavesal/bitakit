import type { ComponentType } from 'react';
import type { ReactNode } from 'react';
import {
  defineInspectorEditorDefinition,
  type InspectorEditor,
  type InspectorEditorDefinition,
} from '../core/definitions.js';
import type { JsonObject, JsonPointer, JsonValue } from '../core/json.js';
import type { ValueSchema } from '../core/schema.js';
import type { Change, ChildTarget, InspectableObject } from '../core/session.js';
import type { ValidationIssue } from '../core/validate.js';
import type { InspectorKit } from './kit.js';
import type { InspectorSay } from './texts.js';

/**
 * What every editor receives. The frame owns label, help and issue display; an editor renders its control(s), writes only
 * through `onChange`/`onReset`/`apply` (relative to its property, one batch = one revision) and never saves by itself.
 * Composite editors label their inner inputs themselves and keep keyboard and screen-reader parity.
 */
export type InspectorEditorProps<O extends JsonObject = JsonObject> = {
  /** The stored value (undefined: missing, so the default applies). */
  value: JsonValue | undefined;
  /** Stored value or default. */
  effective: JsonValue | undefined;
  defaultValue: JsonValue | undefined;
  onChange(value: JsonValue): void;
  /** Removes the override (the default applies again). */
  onReset(): void;
  /** Several changes relative to this property as one batch. */
  apply(changes: Change[]): void;
  schema: ValueSchema;
  choices: { value: string; label: string; icon?: string; disabled?: boolean; hint?: string }[];
  options: O;
  /** Issues at this property or below it, paths relative to it. */
  issues: ValidationIssue[];
  invalid: boolean;
  readOnly: boolean;
  disabledReason?: string;
  label: string;
  inputId: string;
  labelId: string;
  describedBy?: string;
  placeholder?: string;
  /** The property's caption as the Inspector draws it (label, help, lock, reset, tools) – for editors with layout
   *  'captioned', which place it in their own first row; the others never show it. */
  caption?: ReactNode;
  /** Path of the property relative to the inspected object. */
  path: JsonPointer;
  object: InspectableObject;
  /** Opens a nested object or collection item (relative target) as the Inspector's selection. */
  open(target: ChildTarget): void;
  kit: InspectorKit;
  say: InspectorSay;
  locale: string;
};
export type InspectorEditorComponent = ComponentType<InspectorEditorProps<any>>;
export type ReactInspectorEditor = InspectorEditor<InspectorEditorComponent>;

/** Default export of `contributions/inspector-editors/<name>.tsx` (id `<plugin>.<name>`), or a built-in editor with its id. */
export const defineInspectorEditor = <O extends JsonObject = JsonObject>(
  definition: Omit<InspectorEditorDefinition<ComponentType<InspectorEditorProps<O>>>, 'id'> & {
    id?: string;
  },
) => defineInspectorEditorDefinition(definition) as unknown as ReactInspectorEditor;
