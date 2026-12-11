import {
  getAt,
  isObject,
  parsePointer,
  sameJson,
  type JsonObject,
  type JsonPointer,
  type JsonValue,
} from './json.js';

/**
 * The domain schema an object exposes: a serializable description of its values and the rules the browser can check for
 * immediate feedback. It is not a second schema engine; the domain (server) keeps the authoritative validation.
 *
 * Missing values, `null`, `false`, `0` and empty text are different states:
 * - missing (no key): the `default` applies when there is one, otherwise `required` reports it;
 * - `null` is only valid with `nullable: true`;
 * - empty text follows `empty`: 'preserve' (default, checked like any text), 'reject' (an error) or 'missing' (normalized
 *   away before validation and saving).
 * Text length counts Unicode code points by default (`count: 'code-units'` matches JavaScript/zod string length).
 */
type Common = {
  title?: string;
  default?: JsonValue;
  required?: boolean;
  nullable?: boolean;
  readOnly?: boolean;
  /** A registered composite value type (`defineInspectorValueType`); its schema and rules apply, this node may narrow them. */
  valueType?: string;
  /** Rules over this node (validators by id with parameters), e.g. an ordered range or start before end. */
  rules?: RuleRef[];
};
export type StringSchema = Common & {
  type: 'string';
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: 'date' | 'email' | 'url' | 'color' | 'multiline';
  enum?: string[];
  empty?: 'preserve' | 'reject' | 'missing';
  count?: 'code-points' | 'code-units';
};
export type NumberSchema = Common & {
  type: 'integer' | 'number';
  minimum?: number;
  maximum?: number;
  step?: number;
};
/** Exact decimal as a canonical string. `scale` is the stored precision; more digits are rejected unless `excessPrecision: 'round'`
 * (rounded with `rounding` when the draft is normalized, i.e. on save). */
export type DecimalSchema = Common & {
  type: 'decimal';
  scale: number;
  minimum?: string;
  maximum?: string;
  excessPrecision?: 'reject' | 'round';
  rounding?: 'half-even' | 'half-up';
};
export type BooleanSchema = Common & { type: 'boolean' };
export type ObjectSchema = Common & { type: 'object'; properties: Record<string, ValueSchema> };
/** A collection. Items are addressed by the stable `identity` key, never by a stored position; `unique` checks one key across items. */
export type ArraySchema = Common & {
  type: 'array';
  items: ValueSchema;
  identity?: string;
  minItems?: number;
  maxItems?: number;
  unique?: { key: string; ignoreCase?: boolean };
};
/** Any JSON value, checked only by its rules and by the domain (e.g. a field's default, whose shape depends on its type). */
export type AnySchema = Common & { type: 'any' };
export type ValueSchema =
  | StringSchema
  | NumberSchema
  | DecimalSchema
  | BooleanSchema
  | ObjectSchema
  | ArraySchema
  | AnySchema;
export type SchemaType = ValueSchema['type'];

/** A validator by id; `params` are checked against its declared parameters. Versioned so stored rules can be migrated. */
export type RuleRef = {
  validator: string;
  params?: JsonObject;
  severity?: 'error' | 'warning';
  version?: number;
};

/**
 * A bounded condition for presentation (visibility). Paths are relative to the inspected object. No code, no network, no
 * derived values: compare, test presence, combine.
 */
export type Condition =
  | {
      path: JsonPointer;
      equals?: JsonValue;
      notEquals?: JsonValue;
      in?: JsonValue[];
      exists?: boolean;
    }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export function evaluateCondition(condition: Condition, values: JsonValue | undefined): boolean {
  if ('all' in condition) return condition.all.every((item) => evaluateCondition(item, values));
  if ('any' in condition) return condition.any.some((item) => evaluateCondition(item, values));
  if ('not' in condition) return !evaluateCondition(condition.not, values);
  const value = getAt(values, parsePointer(condition.path));
  if (condition.exists !== undefined && (value !== undefined) !== condition.exists) return false;
  if (condition.equals !== undefined && !sameJson(value, condition.equals)) return false;
  if (condition.notEquals !== undefined && sameJson(value, condition.notEquals)) return false;
  if (condition.in && !condition.in.some((item) => sameJson(value, item))) return false;
  return true;
}

/** The schema of the value at a path (array indices step into `items`), or undefined for an unknown path. */
export function schemaAt(
  schema: ValueSchema | undefined,
  segments: readonly string[],
): ValueSchema | undefined {
  let node = schema;
  for (const segment of segments) {
    if (!node) return undefined;
    if (node.type === 'object')
      node = Object.hasOwn(node.properties, segment) ? node.properties[segment] : undefined;
    else if (node.type === 'array') node = /^\d+$/.test(segment) ? node.items : undefined;
    else return undefined;
  }
  return node;
}

const max = (a?: number, b?: number) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b);
const min = (a?: number, b?: number) =>
  a === undefined ? b : b === undefined ? a : Math.min(a, b);

/**
 * A base schema narrowed by a property's own schema: bounds can only get tighter, `required` only stricter, enums only
 * smaller, rules add up. A property can never relax what its type allows.
 */
export function narrow(base: ValueSchema, extra: Partial<ValueSchema>): ValueSchema {
  const { type: _type, ...own } = extra as Partial<ValueSchema> & { type?: string };
  const merged = { ...base, ...own } as ValueSchema & Record<string, unknown>;
  merged.required = Boolean(base.required || extra.required) || undefined;
  if (base.nullable === false || extra.nullable === false) merged.nullable = false;
  merged.rules = [...(base.rules ?? []), ...(extra.rules ?? [])];
  if (!merged.rules.length) delete merged.rules;
  if (base.type === 'integer' || base.type === 'number') {
    const e = extra as Partial<NumberSchema>;
    merged.minimum = max(base.minimum, e.minimum);
    merged.maximum = min(base.maximum, e.maximum);
  }
  if (base.type === 'string') {
    const e = extra as Partial<StringSchema>;
    merged.minLength = max(base.minLength, e.minLength);
    merged.maxLength = min(base.maxLength, e.maxLength);
    if (base.enum && e.enum) merged.enum = base.enum.filter((value) => e.enum!.includes(value));
    if (base.empty === 'reject') merged.empty = 'reject';
  }
  if (base.type === 'object') {
    const e = extra as Partial<ObjectSchema>;
    const properties: Record<string, ValueSchema> = { ...base.properties };
    for (const [key, child] of Object.entries(e.properties ?? {}))
      properties[key] = base.properties[key] ? narrow(base.properties[key], child) : child;
    merged.properties = properties;
  }
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
  return merged;
}

/** Registered composite value types, looked up while resolving a schema (the registry implements this). */
export type ValueTypeLookup = (
  id: string,
) => { schema: ValueSchema; rules?: RuleRef[] } | undefined;
export type ResolvedSchema = {
  schema: ValueSchema;
  missingTypes: { path: JsonPointer; valueType: string }[];
};

/** Replaces every `valueType` node by the registered type narrowed by the node; unknown types are reported, never guessed. */
export function resolveSchema(
  schema: ValueSchema,
  lookup: ValueTypeLookup,
  path: JsonPointer = '',
): ResolvedSchema {
  const missingTypes: ResolvedSchema['missingTypes'] = [];
  let node = schema;
  if (node.valueType) {
    const type = lookup(node.valueType);
    if (!type) missingTypes.push({ path, valueType: node.valueType });
    else
      node = {
        ...narrow(
          { ...type.schema, rules: [...(type.schema.rules ?? []), ...(type.rules ?? [])] },
          node,
        ),
        valueType: node.valueType,
      } as ValueSchema;
  }
  if (node.type === 'object') {
    const properties: Record<string, ValueSchema> = {};
    for (const [key, child] of Object.entries(node.properties)) {
      const resolved = resolveSchema(
        child,
        lookup,
        `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
      );
      properties[key] = resolved.schema;
      missingTypes.push(...resolved.missingTypes);
    }
    node = { ...node, properties };
  } else if (node.type === 'array') {
    const resolved = resolveSchema(node.items, lookup, `${path}/*`);
    node = { ...node, items: resolved.schema };
    missingTypes.push(...resolved.missingTypes);
  }
  return { schema: node, missingTypes };
}

/** True for a plain object value that the schema describes as an object. */
export const isObjectValue = (value: JsonValue | undefined): value is JsonObject => isObject(value);
