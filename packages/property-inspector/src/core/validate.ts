import {
  canonicalDecimal,
  compareDecimal,
  decimalScale,
  isDecimal,
  roundDecimal,
} from './decimal.js';
import {
  getAt,
  isObject,
  parsePointer,
  toPointer,
  type JsonObject,
  type JsonPointer,
  type JsonValue,
} from './json.js';
import type { ObjectSchema, RuleRef, StringSchema, ValueSchema } from './schema.js';

/**
 * One problem with a stable `code`, a message key of the UI language with its arguments, the affected paths (absolute
 * within the aggregate) and a severity. Errors block saving; warnings do not.
 */
export type ValidationIssue = {
  code: string;
  messageKey: string;
  args?: Record<string, string | number>;
  paths: JsonPointer[];
  severity: 'error' | 'warning';
  /** Where it came from: a property rule, a validator id, the server … */
  source?: string;
};

/** What a validator implementation receives; `read` resolves paths relative to the node the rule is on. */
export type ValidatorInput = {
  value: JsonValue | undefined;
  params: JsonObject;
  /** Absolute path of the node the rule is on. */
  at: JsonPointer;
  read(relative: JsonPointer): JsonValue | undefined;
  /** Effective value (stored or the schema default) at a relative path. */
  effective(relative: JsonPointer): JsonValue | undefined;
};
/** A finding of a validator, paths relative to the rule's node ('' = the node). */
export type ValidatorFinding = {
  code: string;
  messageKey: string;
  args?: Record<string, string | number>;
  paths?: JsonPointer[];
};
/** A trusted validator implementation; synchronous checks give immediate feedback, asynchronous ones (uniqueness) arrive later. */
export type InspectorValidatorDefinition = {
  id: string;
  contractVersion: 1;
  /** Shape of `params`, checked with the same validation before the rule runs (wrong params block the write). */
  parametersSchema?: ObjectSchema;
  /** Documentation of the paths its findings point at, e.g. ['/minimum', '/maximum']. */
  issuePaths?: JsonPointer[];
  check(input: ValidatorInput): ValidatorFinding[] | Promise<ValidatorFinding[]>;
};
export type ValidatorLookup = (id: string) => InspectorValidatorDefinition | undefined;

const segmentsOf = (path: JsonPointer) => parsePointer(path);
const length = (text: string, schema: StringSchema) =>
  schema.count === 'code-units' ? text.length : [...text].length;
const validDate = (text: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};
const formats: Record<string, (text: string) => boolean> = {
  date: validDate,
  email: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text),
  url: (text) => {
    try {
      const url = new URL(text);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  },
  color: (text) => /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text),
};

export type Validation = { issues: ValidationIssue[]; pending: Promise<ValidationIssue[]>[] };

/** The value with every schema default applied where the value is missing (objects only, recursively). */
export function effectiveValue(
  schema: ValueSchema | undefined,
  value: JsonValue | undefined,
): JsonValue | undefined {
  if (value === undefined) return schema?.default;
  if (schema?.type === 'object' && isObject(value)) {
    const result: JsonObject = { ...value };
    for (const [key, child] of Object.entries(schema.properties)) {
      const next = effectiveValue(child, Object.hasOwn(value, key) ? value[key] : undefined);
      if (next !== undefined) result[key] = next;
    }
    return result;
  }
  return value;
}

/**
 * Checks a value against its schema. Pure and synchronous except for asynchronous validators, whose results come back in
 * `pending`. A rule whose validator is not installed is an error (`validator.missing`): missing validators never permit
 * an unchecked write.
 */
export function validate(
  schema: ValueSchema,
  value: JsonValue | undefined,
  validators: ValidatorLookup,
  at: JsonPointer = '',
  root: JsonValue | undefined = value,
): Validation {
  const issues: ValidationIssue[] = [];
  const pending: Promise<ValidationIssue[]>[] = [];
  const issue = (
    code: string,
    args?: Record<string, string | number>,
    paths: JsonPointer[] = [at],
  ) =>
    issues.push({
      code,
      messageKey: `inspector.issue.${code}`,
      ...(args ? { args } : {}),
      paths,
      severity: 'error',
      source: 'schema',
    });

  if (value === undefined) {
    if (schema.default === undefined && schema.required) issue('required');
  } else if (value === null) {
    if (!schema.nullable) issue(schema.required ? 'required' : 'null');
  } else {
    switch (schema.type) {
      case 'string': {
        if (typeof value !== 'string') {
          issue('type', { expected: 'text' });
          break;
        }
        if (value === '' && schema.empty === 'reject') {
          issue('empty');
          break;
        }
        if (value === '' && schema.empty === 'missing') break;
        const count = length(value, schema);
        if (schema.minLength !== undefined && count < schema.minLength)
          issue('minLength', { min: schema.minLength, count });
        if (schema.maxLength !== undefined && count > schema.maxLength)
          issue('maxLength', { max: schema.maxLength, count });
        if (schema.enum && !schema.enum.includes(value)) issue('enum');
        if (schema.format && formats[schema.format] && !formats[schema.format]!(value))
          issue(`format.${schema.format}`);
        if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) issue('pattern');
        break;
      }
      case 'integer':
      case 'number': {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          issue('type', { expected: 'number' });
          break;
        }
        if (schema.type === 'integer' && !Number.isInteger(value)) issue('integer');
        if (schema.minimum !== undefined && value < schema.minimum)
          issue('minimum', { min: schema.minimum });
        if (schema.maximum !== undefined && value > schema.maximum)
          issue('maximum', { max: schema.maximum });
        break;
      }
      case 'decimal': {
        if (!isDecimal(value)) {
          issue('decimal', canonicalDecimal(String(value)) ? undefined : { expected: 'decimal' });
          break;
        }
        if (decimalScale(value) > schema.scale && schema.excessPrecision !== 'round')
          issue('scale', { scale: schema.scale });
        if (schema.minimum !== undefined && compareDecimal(value, schema.minimum) < 0)
          issue('minimum', { min: schema.minimum });
        if (schema.maximum !== undefined && compareDecimal(value, schema.maximum) > 0)
          issue('maximum', { max: schema.maximum });
        break;
      }
      case 'boolean':
        if (typeof value !== 'boolean') issue('type', { expected: 'boolean' });
        break;
      case 'any':
        break;
      case 'object': {
        if (!isObject(value)) {
          issue('type', { expected: 'object' });
          break;
        }
        for (const [key, child] of Object.entries(schema.properties)) {
          const result = validate(
            child,
            Object.hasOwn(value, key) ? value[key] : undefined,
            validators,
            `${at}${toPointer([key])}`,
            root,
          );
          issues.push(...result.issues);
          pending.push(...result.pending);
        }
        break;
      }
      case 'array': {
        if (!Array.isArray(value)) {
          issue('type', { expected: 'list' });
          break;
        }
        if (schema.minItems !== undefined && value.length < schema.minItems)
          issue('minItems', { min: schema.minItems });
        if (schema.maxItems !== undefined && value.length > schema.maxItems)
          issue('maxItems', { max: schema.maxItems });
        const ids = new Set<string>();
        value.forEach((item, i) => {
          if (schema.identity) {
            const id = isObject(item) ? item[schema.identity] : undefined;
            if (typeof id !== 'string' || !id || ids.has(id))
              issue('identity', undefined, [`${at}/${i}`]);
            else ids.add(id);
          }
          const result = validate(schema.items, item, validators, `${at}/${i}`, root);
          issues.push(...result.issues);
          pending.push(...result.pending);
        });
        if (schema.unique) {
          const { key, ignoreCase } = schema.unique;
          const seen = new Map<string, number[]>();
          value.forEach((item, i) => {
            const raw = isObject(item) ? item[key] : undefined;
            if (typeof raw !== 'string' || !raw) return;
            const normalized = ignoreCase ? raw.toLocaleLowerCase('en') : raw;
            seen.set(normalized, [...(seen.get(normalized) ?? []), i]);
          });
          for (const [, positions] of seen)
            if (positions.length > 1)
              issue(
                'unique',
                { count: positions.length },
                positions.map((i) => `${at}/${i}${toPointer([key])}`),
              );
        }
        break;
      }
    }
  }
  for (const rule of schema.rules ?? []) {
    const result = runRule(rule, schema, value, validators, at);
    issues.push(...result.issues);
    pending.push(...result.pending);
  }
  return { issues, pending };
}

function runRule(
  rule: RuleRef,
  schema: ValueSchema,
  value: JsonValue | undefined,
  validators: ValidatorLookup,
  at: JsonPointer,
): Validation {
  const severity = rule.severity ?? 'error';
  const validator = validators(rule.validator);
  if (!validator)
    return {
      issues: [
        {
          code: 'validator.missing',
          messageKey: 'inspector.issue.validator.missing',
          args: { validator: rule.validator },
          paths: [at],
          severity: 'error',
          source: rule.validator,
        },
      ],
      pending: [],
    };
  const params = rule.params ?? {};
  if (validator.parametersSchema) {
    const check = validate(validator.parametersSchema, params, () => undefined);
    if (check.issues.some((item) => item.severity === 'error'))
      return {
        issues: [
          {
            code: 'validator.params',
            messageKey: 'inspector.issue.validator.params',
            args: { validator: rule.validator },
            paths: [at],
            severity: 'error',
            source: rule.validator,
          },
        ],
        pending: [],
      };
  }
  const node = value;
  const input: ValidatorInput = {
    value: node,
    params,
    at,
    read: (relative) => getAt(node, segmentsOf(relative)),
    effective: (relative) => getAt(effectiveValue(schema, node), segmentsOf(relative)),
  };
  const toIssues = (findings: ValidatorFinding[]): ValidationIssue[] =>
    findings.map((finding) => ({
      code: finding.code,
      messageKey: finding.messageKey,
      ...(finding.args ? { args: finding.args } : {}),
      paths: (finding.paths?.length ? finding.paths : ['']).map((path) => `${at}${path}`),
      severity,
      source: rule.validator,
    }));
  try {
    const result = validator.check(input);
    if (result instanceof Promise)
      return {
        issues: [],
        pending: [
          result.then(toIssues, () => [
            {
              code: 'validator.failed',
              messageKey: 'inspector.issue.validator.failed',
              args: { validator: rule.validator },
              paths: [at],
              severity: 'error' as const,
              source: rule.validator,
            },
          ]),
        ],
      };
    return { issues: toIssues(result), pending: [] };
  } catch {
    return {
      issues: [
        {
          code: 'validator.failed',
          messageKey: 'inspector.issue.validator.failed',
          args: { validator: rule.validator },
          paths: [at],
          severity: 'error',
          source: rule.validator,
        },
      ],
      pending: [],
    };
  }
}

export type NormalizationNote = {
  path: JsonPointer;
  messageKey: string;
  args?: Record<string, string | number>;
};
/**
 * The deterministic normalization before validation and saving: empty text with `empty: 'missing'` becomes missing, and
 * decimals with `excessPrecision: 'round'` are rounded to their scale. Each change comes with a note for the user.
 */
export function normalize(
  schema: ValueSchema,
  value: JsonValue | undefined,
  at: JsonPointer = '',
): { value: JsonValue | undefined; notes: NormalizationNote[] } {
  const notes: NormalizationNote[] = [];
  if (value === undefined || value === null) return { value, notes };
  if (schema.type === 'string' && value === '' && schema.empty === 'missing') {
    notes.push({ path: at, messageKey: 'inspector.note.emptyRemoved' });
    return { value: undefined, notes };
  }
  if (
    schema.type === 'decimal' &&
    typeof value === 'string' &&
    isDecimal(value) &&
    schema.excessPrecision === 'round' &&
    decimalScale(value) > schema.scale
  ) {
    const rounded = roundDecimal(value, schema.scale, schema.rounding);
    notes.push({
      path: at,
      messageKey: 'inspector.note.rounded',
      args: { from: value, to: rounded },
    });
    return { value: rounded, notes };
  }
  if (schema.type === 'object' && isObject(value)) {
    const result: JsonObject = {};
    for (const [key, child] of Object.entries(value)) {
      const property = Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
      if (!property) {
        result[key] = child;
        continue;
      } // unknown data (e.g. a disabled plugin's) is kept as it is
      const next = normalize(property, child, `${at}${toPointer([key])}`);
      notes.push(...next.notes);
      if (next.value !== undefined) result[key] = next.value;
    }
    return { value: result, notes };
  }
  if (schema.type === 'array' && Array.isArray(value)) {
    const items = value.map((item, i) => {
      const next = normalize(schema.items, item, `${at}/${i}`);
      notes.push(...next.notes);
      return next.value ?? null;
    });
    return { value: items, notes };
  }
  return { value, notes };
}

/** Problems of the schema itself: every default must pass its own rules. Reported as errors of the object. */
export function defaultProblems(
  schema: ValueSchema,
  validators: ValidatorLookup,
  at: JsonPointer = '',
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (schema.default !== undefined) {
    const { issues } = validate(
      { ...schema, default: undefined, rules: [] } as ValueSchema,
      schema.default,
      validators,
      at,
    );
    if (issues.some((item) => item.severity === 'error'))
      problems.push({
        code: 'default.invalid',
        messageKey: 'inspector.issue.default.invalid',
        paths: [at],
        severity: 'error',
        source: 'schema',
      });
  }
  if (schema.type === 'object')
    for (const [key, child] of Object.entries(schema.properties))
      problems.push(...defaultProblems(child, validators, `${at}${toPointer([key])}`));
  return problems;
}
