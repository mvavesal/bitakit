import type { JsonObject, JsonPointer } from './json.js';
import type { Condition, RuleRef, SchemaType, ValueSchema } from './schema.js';
import type { InspectorValidatorDefinition } from './validate.js';

/**
 * The contracts plugins write against. Each `define…` returns plain, literal data marked with its kind, so BitaKit discovery can find
 * it in `contributions/<folder>/<name>.ts(x)` (the id is `<plugin>.<file name>`) and the registry can check it. Built-in
 * definitions use the reserved `inspector.` prefix.
 */
export const inspectorKind = {
  editor: 'inspector.editor',
  descriptor: 'inspector.descriptor',
  section: 'inspector.section',
  validator: 'inspector.validator',
  valueType: 'inspector.value-type',
} as const;
type Marked<K extends string, T> = T & { kind: K };

/** Which values an editor can show: schema types, and optionally only certain enum values, a format or a value type. */
export type EditorAccepts = {
  type: SchemaType | SchemaType[];
  enum?: string[];
  format?: string;
  valueType?: string;
};
/**
 * An editor implementation. `id` is its role and implementation name at once; `implements` lists other roles it can stand
 * in for when the application binds it (`editorBindings`), `replaces` makes it the automatic replacement of one role while
 * it is installed (two automatic replacements of one role are an error, never "last one wins"). `component` is the React
 * component (typed in the React layer).
 */
export type InspectorEditorDefinition<C = unknown> = {
  id: string;
  contractVersion: 1;
  label?: string;
  accepts: EditorAccepts;
  implements?: string[];
  replaces?: string;
  /** 'inline' puts a small control beside its label on one line (switches); the default puts the label above. 'captioned'
   *  (2026-11-13): the editor has a first row of its own (e.g. a Value / Compose switch) and draws the property's caption
   *  there – the label, help, lock, reset and tools it gets as `caption` – so a label never shows twice. */
  layout?: 'row' | 'stacked' | 'inline' | 'captioned';
  component: C;
};
export type InspectorEditor<C = unknown> = Marked<
  typeof inspectorKind.editor,
  InspectorEditorDefinition<C>
>;

/** A choice; `disabled` with a `hint` keeps it visible but unavailable (e.g. a component whose requirements are not met). */
export type ChoiceDescriptor = {
  value: string;
  label?: string;
  labelKey?: string;
  icon?: string;
  disabled?: boolean;
  hint?: string;
};
/** One property binding. Labels and help are literal or UI-language keys; editor options shape interaction, never legal values. */
export type PropertyDescriptor = {
  id: string;
  path: JsonPointer;
  label?: string;
  labelKey?: string;
  /** Visually hidden label (screen readers keep it), e.g. the Y beside "Position X" sharing one caption. The line stays, so halves align. */
  hideLabel?: boolean;
  help?: string;
  helpKey?: string;
  placeholder?: string;
  placeholderKey?: string;
  /** Editor role (or implementation, with `editorPolicy: 'pinned'`). Absent: chosen from the schema. */
  editor?: string;
  editorPolicy?: 'default' | 'pinned';
  editorOptions?: JsonObject;
  choices?: ChoiceDescriptor[];
  /** Presentation only: hidden properties keep their values and their rules still apply. */
  visibleWhen?: Condition;
  /** 'half' shares a line with the next half property (from 288px of Inspector width), 'full' takes the line. Default: 'full',
   * or 'half' in a section with `columns: 2`. */
  span?: 'full' | 'half';
  /** Objects: 'inline' shows their properties as a compact group, 'navigate' (default) opens them as the selection. */
  nested?: 'inline' | 'navigate';
  /** Collections: the item property that names an item in lists and the breadcrumb, and the template of a new item. */
  itemLabelPath?: JsonPointer;
  itemKind?: string;
  template?: JsonObject;
  /** Offers ↺ to remove the value even without a default (an optional value that may be absent). */
  clearable?: boolean;
  /** Why it is read-only although the schema would allow a change (shown as the tooltip of the lock). */
  readOnlyReason?: string;
  readOnlyReasonKey?: string;
};
export type SectionDescriptor = {
  id: string;
  title?: string;
  titleKey?: string;
  help?: string;
  helpKey?: string;
  order?: number;
  /** Presentation only: the whole section shows while this holds (e.g. only for objects of some type). Its values stay. */
  visibleWhen?: Condition;
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** 2 makes 'half' the default span of its properties. */
  columns?: 1 | 2;
  properties: PropertyDescriptor[];
};
export type InspectorDescriptorDefinition = {
  id: string;
  formatVersion: 1;
  objectKind: string;
  title?: string;
  titleKey?: string;
  /** The property that names an object in breadcrumbs and lists (e.g. '/label'). */
  labelPath?: JsonPointer;
  sections: SectionDescriptor[];
};
export type InspectorDescriptor = Marked<
  typeof inspectorKind.descriptor,
  InspectorDescriptorDefinition
>;
/** A section a plugin adds to another object kind's descriptor. `objectKind` is one kind, or every kind under a prefix
 *  (`content-builder.field.*`); with `section.visibleWhen` it then shows only where it applies. */
export type InspectorSectionDefinition = {
  id: string;
  objectKind: string;
  section: SectionDescriptor;
};
export type InspectorSection = Marked<typeof inspectorKind.section, InspectorSectionDefinition>;
export type InspectorValidator = Marked<
  typeof inspectorKind.validator,
  InspectorValidatorDefinition
>;
/** A composite value with its own schema and rules, e.g. a number range; `defaultEditor` is the role that edits it. */
export type InspectorValueTypeDefinition = {
  id: string;
  contractVersion: 1;
  label?: string;
  schema: ValueSchema;
  rules?: RuleRef[];
  defaultEditor?: string;
};
export type InspectorValueType = Marked<
  typeof inspectorKind.valueType,
  InspectorValueTypeDefinition
>;

// In a contribution file the id is optional (the file name gives it); when written it must match.
type WithOptionalId<T extends { id: string }> = Omit<T, 'id'> & { id?: string };
export const defineInspector = (definition: WithOptionalId<InspectorDescriptorDefinition>) =>
  ({ kind: inspectorKind.descriptor, id: '', ...definition }) as InspectorDescriptor;
export const defineInspectorSection = (definition: WithOptionalId<InspectorSectionDefinition>) =>
  ({ kind: inspectorKind.section, id: '', ...definition }) as InspectorSection;
export const defineInspectorValidator = (
  definition: WithOptionalId<InspectorValidatorDefinition>,
) => ({ kind: inspectorKind.validator, id: '', ...definition }) as InspectorValidator;
export const defineInspectorValueType = (
  definition: WithOptionalId<InspectorValueTypeDefinition>,
) => ({ kind: inspectorKind.valueType, id: '', ...definition }) as InspectorValueType;
export const defineInspectorEditorDefinition = <C>(
  definition: WithOptionalId<InspectorEditorDefinition<C>>,
) => ({ kind: inspectorKind.editor, id: '', ...definition }) as InspectorEditor<C>;

const marked =
  <K extends string>(kind: K) =>
  (value: unknown): value is { kind: K; id: string } =>
    !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === kind;
export const isInspectorEditor = marked(inspectorKind.editor) as (
  value: unknown,
) => value is InspectorEditor;
export const isInspectorDescriptor = marked(inspectorKind.descriptor) as (
  value: unknown,
) => value is InspectorDescriptor;
export const isInspectorSection = marked(inspectorKind.section) as (
  value: unknown,
) => value is InspectorSection;
export const isInspectorValidator = marked(inspectorKind.validator) as (
  value: unknown,
) => value is InspectorValidator;
export const isInspectorValueType = marked(inspectorKind.valueType) as (
  value: unknown,
) => value is InspectorValueType;
