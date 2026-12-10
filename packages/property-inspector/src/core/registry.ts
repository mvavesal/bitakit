import { compareDecimal, isDecimal } from './decimal.js';
import {
  defineInspectorValidator,
  type InspectorDescriptor,
  type InspectorEditor,
  type InspectorSection,
  type InspectorValidator,
  type InspectorValueType,
  type PropertyDescriptor,
} from './definitions.js';
import { type JsonValue } from './json.js';
import type { ValueSchema } from './schema.js';

/** The application's choice of implementation per editor role, e.g. { 'design.color': 'better-pickers.color' }. */
export type EditorBindings = Readonly<Record<string, string>>;
export type CompositionProblem = {
  code: 'editor.ambiguous' | 'binding.unknown' | 'binding.incompatible';
  role: string;
  candidates?: string[];
  message: string;
};
export type EditorResolution =
  | {
      editor: InspectorEditor;
      via: 'pinned' | 'binding' | 'replacement' | 'descriptor' | 'schema';
      role: string;
    }
  | {
      editor?: undefined;
      readOnlyReason: 'editor.pinned-missing' | 'editor.ambiguous' | 'editor.none';
      role: string;
    };
export type RegistryContents = {
  editors?: readonly InspectorEditor[];
  descriptors?: readonly InspectorDescriptor[];
  sections?: readonly InspectorSection[];
  validators?: readonly InspectorValidator[];
  valueTypes?: readonly InspectorValueType[];
};

/** Whether an editor can show values of this schema (type, enum subset, format, value type). */
export function editorAccepts(editor: InspectorEditor, schema: ValueSchema): boolean {
  const { accepts } = editor;
  const types = Array.isArray(accepts.type) ? accepts.type : [accepts.type];
  if (!types.includes(schema.type)) return false;
  if (accepts.valueType && schema.valueType !== accepts.valueType) return false;
  if (accepts.format && (schema.type !== 'string' || schema.format !== accepts.format))
    return false;
  if (accepts.enum) {
    if (schema.type !== 'string' || !schema.enum) return false;
    if (!schema.enum.every((value) => accepts.enum!.includes(value))) return false;
  }
  return true;
}

/** An editor can fill a role it is named after, declares in `implements` or replaces automatically. */
export const fillsRole = (editor: InspectorEditor, role: string) =>
  editor.id === role || editor.replaces === role || Boolean(editor.implements?.includes(role));

/** The role that edits a schema when no descriptor names one. */
export function schemaEditorRole(
  schema: ValueSchema,
  valueType?: (id: string) => InspectorValueType | undefined,
): string {
  if (schema.valueType) return valueType?.(schema.valueType)?.defaultEditor ?? 'inspector.object';
  switch (schema.type) {
    case 'string':
      return schema.enum
        ? 'inspector.choice'
        : schema.format === 'date'
          ? 'inspector.date'
          : schema.format === 'color'
            ? 'inspector.color'
            : schema.format === 'multiline'
              ? 'inspector.multiline'
              : 'inspector.text';
    case 'integer':
    case 'number':
      return 'inspector.number';
    case 'decimal':
      return 'inspector.decimal';
    case 'boolean':
      return 'inspector.switch';
    case 'object':
      return 'inspector.object';
    case 'array':
      return 'inspector.collection';
    case 'any':
      return 'inspector.json';
  }
}

const comparable = (a: JsonValue | undefined, b: JsonValue | undefined): number | null => {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (isDecimal(a) && isDecimal(b)) return compareDecimal(a, b);
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  return null;
};
/** Built in: `inspector.ordered` – the value at `lower` may not exceed the one at `upper` (numbers, decimals, ISO dates).
 * A missing end is fine; `allowEqual: false` also refuses equal values. */
export const orderedValidator = defineInspectorValidator({
  id: 'inspector.ordered',
  contractVersion: 1,
  issuePaths: ['lower', 'upper'],
  parametersSchema: {
    type: 'object',
    properties: {
      lower: { type: 'string', required: true },
      upper: { type: 'string', required: true },
      allowEqual: { type: 'boolean' },
    },
  },
  check({ params, effective }) {
    const lower = String(params.lower);
    const upper = String(params.upper);
    const low = effective(lower);
    const high = effective(upper);
    if (low === undefined || low === null || high === undefined || high === null) return [];
    const order = comparable(low, high);
    if (order === null) return [];
    if (order > 0 || (order === 0 && params.allowEqual === false))
      return [
        {
          code: 'ordered',
          messageKey: 'inspector.issue.ordered',
          args: { lower: String(low), upper: String(high) },
          paths: [lower, upper],
        },
      ];
    return [];
  },
}) as InspectorValidator;

/**
 * Everything installed: editors, descriptors, sections, validators and value types, each with an owner (the plugin) so a
 * disabled plugin's contributions leave again. A second definition with an id that exists is an error, never a silent
 * replacement; two automatic replacements of one role without an application binding are a composition problem.
 */
/** A section's object kind names one kind, or every kind under a prefix: `content-builder.field.*`. */
const kindMatches = (pattern: string, kind: string) =>
  pattern === kind || (pattern.endsWith('.*') && kind.startsWith(pattern.slice(0, -1)));

export function createInspectorRegistry(initial: RegistryContents = {}) {
  const editors = new Map<string, InspectorEditor>();
  const descriptors = new Map<string, InspectorDescriptor>();
  const sections = new Map<string, InspectorSection>();
  const validators = new Map<string, InspectorValidator>([[orderedValidator.id, orderedValidator]]);
  const valueTypes = new Map<string, InspectorValueType>();
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };

  function add(contents: RegistryContents, owner = 'app') {
    const plan: [Map<string, { id: string }>, { id: string }, string][] = [];
    const check = (
      map: Map<string, { id: string }>,
      items: readonly { id: string }[] | undefined,
      what: string,
      key: (item: { id: string }) => string = (item) => item.id,
    ) => {
      const seen = new Set<string>();
      for (const item of items ?? []) {
        const id = key(item);
        if (!item.id) throw new Error(`${owner}: a ${what} needs an id.`);
        if (map.has(id) || seen.has(id))
          throw new Error(
            `${owner}: the ${what} "${id}" exists already. Use an editor binding or 'replaces' instead of a second definition.`,
          );
        seen.add(id);
        plan.push([map, item, id]);
      }
    };
    check(editors, contents.editors, 'editor');
    check(
      descriptors,
      contents.descriptors,
      'inspector for object kind',
      (item) => (item as InspectorDescriptor).objectKind,
    );
    check(
      sections,
      contents.sections,
      'section',
      (item) => `${(item as InspectorSection).objectKind}:${(item as InspectorSection).section.id}`,
    );
    check(validators, contents.validators, 'validator');
    check(valueTypes, contents.valueTypes, 'value type');
    for (const [map, item, id] of plan) map.set(id, item);
    if (plan.length) changed();
    return () => {
      for (const [map, item, id] of plan) if (map.get(id) === item) map.delete(id);
      if (plan.length) changed();
    };
  }
  add(initial, 'inspector');

  const editor = (id: string) => editors.get(id);
  const valueType = (id: string) => valueTypes.get(id);
  function replacements(role: string, schema?: ValueSchema) {
    return [...editors.values()].filter(
      (item) => item.replaces === role && (!schema || editorAccepts(item, schema)),
    );
  }
  function resolveEditor(
    property: PropertyDescriptor | undefined,
    schema: ValueSchema,
    bindings: EditorBindings = {},
  ): EditorResolution {
    const fits = (item: InspectorEditor | undefined): item is InspectorEditor =>
      !!item && editorAccepts(item, schema);
    if (property?.editorPolicy === 'pinned' && property.editor) {
      const pinned = editors.get(property.editor);
      return fits(pinned)
        ? { editor: pinned, via: 'pinned', role: property.editor }
        : { readOnlyReason: 'editor.pinned-missing', role: property.editor };
    }
    const attempt = (role: string, own: 'descriptor' | 'schema'): EditorResolution | null => {
      const bound = bindings[role] ? editors.get(bindings[role]!) : undefined;
      if (fits(bound) && fillsRole(bound, role)) return { editor: bound, via: 'binding', role };
      const replacing = replacements(role, schema);
      if (replacing.length > 1) return { readOnlyReason: 'editor.ambiguous', role };
      if (replacing.length === 1) return { editor: replacing[0]!, via: 'replacement', role };
      const self = editors.get(role);
      return fits(self) ? { editor: self, via: own, role } : null;
    };
    const fallback = schemaEditorRole(schema, valueType);
    // A specialised default (colour, date, choice) that is not installed falls back to the plain editor of the type.
    const plain = schema.type === 'string' ? 'inspector.text' : fallback;
    return (
      (property?.editor ? attempt(property.editor, 'descriptor') : null) ??
      attempt(fallback, 'schema') ??
      (plain !== fallback ? attempt(plain, 'schema') : null) ?? {
        readOnlyReason: 'editor.none',
        role: property?.editor ?? fallback,
      }
    );
  }
  /** Problems the composition must refuse: ambiguous automatic replacements and bindings to missing or unfit editors. */
  function problems(bindings: EditorBindings = {}): CompositionProblem[] {
    const found: CompositionProblem[] = [];
    const roles = new Set(
      [...editors.values()]
        .map((item) => item.replaces)
        .filter((role): role is string => Boolean(role)),
    );
    for (const role of roles) {
      const replacing = replacements(role);
      const bound = bindings[role] ? editors.get(bindings[role]!) : undefined;
      if (replacing.length > 1 && !bound)
        found.push({
          code: 'editor.ambiguous',
          role,
          candidates: replacing.map((item) => item.id),
          message: `Several editors replace "${role}" (${replacing.map((item) => item.id).join(', ')}); choose one with an editor binding.`,
        });
    }
    for (const [role, id] of Object.entries(bindings)) {
      const bound = editors.get(id);
      if (!bound)
        found.push({
          code: 'binding.unknown',
          role,
          message: `The editor "${id}" bound to "${role}" is not installed.`,
        });
      else if (!fillsRole(bound, role))
        found.push({
          code: 'binding.incompatible',
          role,
          message: `The editor "${id}" does not implement "${role}".`,
        });
    }
    return found;
  }
  /** The descriptor of an object kind (or the one an object brings itself) with the sections other plugins add, ordered by
   * `order` (then as declared). */
  function descriptor(
    objectKind: string,
    given?: InspectorDescriptor,
  ): InspectorDescriptor | undefined {
    const own = given ?? descriptors.get(objectKind);
    const extra = [...sections.values()]
      .filter((item) => kindMatches(item.objectKind, objectKind))
      .map((item) => item.section);
    if (!own && !extra.length) return undefined;
    const base: InspectorDescriptor = own ?? {
      kind: 'inspector.descriptor',
      id: `${objectKind}.derived`,
      formatVersion: 1,
      objectKind,
      sections: [],
    };
    const all = [...base.sections, ...extra].map((section, index) => ({ section, index }));
    all.sort(
      (a, b) =>
        (a.section.order ?? (a.index + 1) * 10) - (b.section.order ?? (b.index + 1) * 10) ||
        a.index - b.index,
    );
    return { ...base, sections: all.map((item) => item.section) };
  }
  return {
    add,
    editor,
    valueType,
    resolveEditor,
    problems,
    descriptor,
    validator: (id: string) => validators.get(id),
    editors: () => [...editors.values()],
    /** Every installed value type (a host may give each plugin's own type a place in its objects, e.g. `<plugin>.field`). */
    valueTypes: () => [...valueTypes.values()],
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,
  };
}
export type InspectorRegistry = ReturnType<typeof createInspectorRegistry>;
