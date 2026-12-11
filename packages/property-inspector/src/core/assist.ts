import type { PropertyDescriptor, SectionDescriptor } from './definitions.js';
import {
  InspectorError,
  getAt,
  isUnder,
  parsePointer,
  sameJson,
  toPointer,
  type JsonPointer,
  type JsonValue,
} from './json.js';
import type { EditorBindings, InspectorRegistry } from './registry.js';
import { evaluateCondition, schemaAt, type ValueSchema } from './schema.js';
import type { Change, InspectableObject, ObjectSnapshot } from './session.js';
import { effectiveValue } from './validate.js';

// The selected object in words and values, for whoever helps the person from outside the Inspector (2026-11-11, user: „the
// assistant could connect to the property browser, understand the properties and apply changes to the selected object … in
// the content designer, the email designer, the workflow designer – they all use the same components“). `describeObject` lists
// exactly the properties the Inspector shows right now (visible sections, the object's own presentation, plugin sections),
// each with its label, kind, value, choices and whether it may change; `applyProperties` sets values through the object's own
// `apply` – the same draft, validation, undo and host callback as typing into the Inspector. Never more than the person can.

export type InspectedKind = 'text' | 'integer' | 'number' | 'decimal' | 'yesno' | 'list';
export type InspectedProperty = {
  path: JsonPointer;
  label: string;
  section?: string;
  kind: InspectedKind;
  help?: string;
  /** Absent = not set (the default applies). Long texts are cut (`cut`), so a change must give the whole new text. */
  value?: JsonValue;
  default?: JsonValue;
  cut?: true;
  choices?: { value: string; label: string }[];
  minimum?: number | string;
  maximum?: number | string;
  maxLength?: number;
  /** Why it cannot be changed (true = read-only without a reason). */
  readOnly?: string | true;
};
export type InspectedObject = {
  key: string;
  kind: string;
  id: string;
  title: string;
  name?: string;
  properties: InspectedProperty[];
};
/** `value: null` removes the value (back to the default). */
export type PropertyChange = { path: JsonPointer; value: JsonValue };
export type PropertyProblem =
  | 'unknownProperty'
  | 'readOnly'
  | 'wrongType'
  | 'notAChoice'
  | 'outOfRange'
  | 'invalid';
export type AssistContext = {
  registry: InspectorRegistry;
  say(key: string, args?: Record<string, string | number>): string;
  bindings?: EditorBindings;
};

const humanize = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/^./, (char) => char.toUpperCase());
/** Values that must never leave the Inspector: anything whose name, editor or value type speaks of a secret. */
const secretive = /secret|password|passwort|token|credential|api[-_ ]?key/i;
export const valueLimit = 1200;

/** Sections from the schema when no descriptor exists: one section with every property in schema order. */
export function derivedSections(schema: ValueSchema | undefined): SectionDescriptor[] {
  if (schema?.type !== 'object') return [];
  return [
    {
      id: 'properties',
      properties: Object.keys(schema.properties).map((key) => ({
        id: key,
        path: toPointer([key]),
      })),
    },
  ];
}
export const writableAt = (snapshot: ObjectSnapshot, path: JsonPointer) =>
  snapshot.writablePaths.some((allowed) => isUnder(path, allowed));

/** What a tool on one property is told (2026-11-11): which object, which property, in the panel's own words. */
export type PropertyToolContext = {
  object: string;
  path: JsonPointer;
  label: string;
  kind: InspectedKind;
};
/** The kind a helper may read and set, or null: nested objects, collections of objects, free JSON and secrets are not offered. */
export const assistableKind = (
  property: PropertyDescriptor,
  node: ValueSchema,
): InspectedKind | null =>
  secretive.test(`${property.path} ${property.editor ?? ''} ${node.valueType ?? ''}`)
    ? null
    : kindOf(node);

const kindOf = (node: ValueSchema): InspectedKind | null => {
  if (node.type === 'string') return 'text';
  if (node.type === 'integer' || node.type === 'number' || node.type === 'decimal')
    return node.type;
  if (node.type === 'boolean') return 'yesno';
  if (
    node.type === 'array' &&
    (node.items.type === 'string' || node.items.type === 'integer' || node.items.type === 'number')
  )
    return 'list';
  return null; // nested objects, collections of objects and free JSON are opened in the Inspector, not set from outside
};
const choicesOf = (property: PropertyDescriptor, node: ValueSchema, say: AssistContext['say']) => {
  const listed = (property.choices ?? [])
    .filter((choice) => !choice.disabled)
    .map((choice) => ({
      value: choice.value,
      label: choice.label ?? (choice.labelKey ? say(choice.labelKey) : choice.value),
    }));
  if (listed.length) return listed;
  const own =
    node.type === 'string'
      ? (node as { enum?: string[] }).enum
      : node.type === 'array' && node.items.type === 'string'
        ? (node.items as { enum?: string[] }).enum
        : undefined;
  return own?.map((value) => ({ value, label: value }));
};

type Row = { property: PropertyDescriptor; node: ValueSchema; described: InspectedProperty };
function rows(
  object: InspectableObject,
  { registry, say, bindings }: AssistContext,
): { snapshot: ObjectSnapshot; rows: Row[] } {
  const snapshot = object.read();
  const schema = object.schema();
  const descriptor = registry.descriptor(object.kind, object.presentation());
  const sections = descriptor?.sections.length ? descriptor.sections : derivedSections(schema);
  const effective = schema ? effectiveValue(schema, snapshot.values) : snapshot.values;
  const found: Row[] = [];
  for (const section of sections) {
    if (section.visibleWhen && !evaluateCondition(section.visibleWhen, effective)) continue;
    const title = section.title ?? (section.titleKey ? say(section.titleKey) : undefined);
    for (const property of section.properties) {
      if (property.visibleWhen && !evaluateCondition(property.visibleWhen, effective)) continue;
      const segments = parsePointer(property.path);
      const node = schemaAt(schema, segments);
      const kind = node ? assistableKind(property, node) : null;
      if (!node || !kind || found.some((row) => row.property.path === property.path)) continue;
      const label =
        property.label ??
        (property.labelKey
          ? say(property.labelKey)
          : (node.title ?? humanize(segments.at(-1) ?? property.id)));
      const resolution = registry.resolveEditor(property, node, bindings);
      const reason =
        snapshot.readOnlyReasons[property.path] ??
        property.readOnlyReason ??
        (property.readOnlyReasonKey ? say(property.readOnlyReasonKey) : undefined);
      const locked =
        !writableAt(snapshot, property.path) ||
        Boolean(node.readOnly) ||
        !resolution.editor ||
        Boolean(reason);
      const raw = getAt(snapshot.values, segments);
      const long = typeof raw === 'string' && raw.length > valueLimit;
      const choices = choicesOf(property, node, say);
      const help = property.help ?? (property.helpKey ? say(property.helpKey) : undefined);
      found.push({
        property,
        node,
        described: {
          path: property.path,
          label,
          ...(title ? { section: title } : {}),
          kind,
          ...(help ? { help: help.slice(0, 200) } : {}),
          ...(raw !== undefined
            ? { value: long ? `${(raw as string).slice(0, valueLimit)}…` : raw }
            : {}),
          ...(long ? { cut: true as const } : {}),
          ...(node.default !== undefined ? { default: node.default } : {}),
          ...(choices?.length ? { choices: choices.slice(0, 60) } : {}),
          ...('minimum' in node && node.minimum !== undefined ? { minimum: node.minimum } : {}),
          ...('maximum' in node && node.maximum !== undefined ? { maximum: node.maximum } : {}),
          ...(node.type === 'string' && node.maxLength !== undefined
            ? { maxLength: node.maxLength }
            : {}),
          ...(locked ? { readOnly: reason ?? true } : {}),
        },
      });
    }
  }
  return { snapshot, rows: found };
}

/** What the Inspector shows of this object right now, as data. */
export function describeObject(object: InspectableObject, context: AssistContext): InspectedObject {
  const { snapshot, rows: found } = rows(object, context);
  const descriptor = context.registry.descriptor(object.kind, object.presentation());
  const title =
    descriptor?.title ??
    (descriptor?.titleKey
      ? context.say(descriptor.titleKey)
      : humanize(object.kind.split(/[.:/]/).at(-1) ?? object.kind));
  const named = descriptor?.labelPath
    ? getAt(snapshot.values, parsePointer(descriptor.labelPath))
    : (snapshot.values.label ?? snapshot.values.name ?? snapshot.values.title);
  return {
    key: object.key,
    kind: object.kind,
    id: object.ref.id,
    title,
    ...(typeof named === 'string' && named.trim() ? { name: named.trim().slice(0, 120) } : {}),
    properties: found.map((row) => row.described),
  };
}

const numeric = (value: JsonValue) => typeof value === 'number' && Number.isFinite(value);
function problemOf(row: Row | undefined, value: JsonValue): PropertyProblem | null {
  if (!row) return 'unknownProperty';
  const { node, described } = row;
  if (described.readOnly) return 'readOnly';
  if (value === null) return null;
  const among = (item: JsonValue) =>
    !described.choices || described.choices.some((choice) => choice.value === String(item));
  switch (described.kind) {
    case 'text':
      if (typeof value !== 'string') return 'wrongType';
      if (!among(value)) return 'notAChoice';
      return described.maxLength !== undefined && value.length > described.maxLength
        ? 'outOfRange'
        : null;
    case 'yesno':
      return typeof value === 'boolean' ? null : 'wrongType';
    case 'integer':
    case 'number': {
      if (!numeric(value) || (described.kind === 'integer' && !Number.isInteger(value)))
        return 'wrongType';
      const { minimum, maximum } = node as { minimum?: number; maximum?: number };
      return (minimum !== undefined && (value as number) < minimum) ||
        (maximum !== undefined && (value as number) > maximum)
        ? 'outOfRange'
        : null;
    }
    case 'decimal':
      return (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) || numeric(value)
        ? null
        : 'wrongType';
    case 'list':
      return Array.isArray(value) &&
        value.every((item) => typeof item === 'string' || numeric(item))
        ? value.every(among)
          ? null
          : 'notAChoice'
        : 'wrongType';
  }
}
const stored = (row: Row, value: JsonValue): JsonValue =>
  row.described.kind === 'decimal' && typeof value === 'number' ? String(value) : value;

/** Would these changes be taken? One answer per change (null = yes); nothing changes. */
export function checkProperties(
  object: InspectableObject,
  context: AssistContext,
  changes: readonly PropertyChange[],
): (PropertyProblem | null)[] {
  const { rows: found } = rows(object, context);
  return changes.map((change) =>
    problemOf(
      found.find((row) => row.property.path === change.path),
      change.value,
    ),
  );
}

/** Sets the values that pass as ONE draft change of the object (source `assistant`); the rest is answered with its problem. */
export function applyProperties(
  object: InspectableObject,
  context: AssistContext,
  changes: readonly PropertyChange[],
): (PropertyProblem | null)[] {
  const { rows: found } = rows(object, context);
  const answers = changes.map((change) =>
    problemOf(
      found.find((row) => row.property.path === change.path),
      change.value,
    ),
  );
  const steps: Change[] = changes.flatMap((change, index): Change[] => {
    if (answers[index]) return [];
    const row = found.find((item) => item.property.path === change.path)!;
    const current = getAt(object.read().values, parsePointer(change.path));
    if (change.value === null)
      return current === undefined ? [] : [{ op: 'reset' as const, path: change.path }];
    const value = stored(row, change.value);
    return sameJson(current, value) ? [] : [{ op: 'set' as const, path: change.path, value }];
  });
  if (!steps.length) return answers;
  try {
    object.apply(steps, 'assistant');
  } catch (error) {
    if (!(error instanceof InspectorError)) throw error;
    return answers.map((answer) => answer ?? 'invalid');
  }
  return answers;
}
