// The fields of a form, read from a zod object (2026-12-11): what a screen needs to ask for a
// plugin's settings without writing the form by hand – an integration's keys, a workflow step's
// values. Each field may carry `.meta({ title, description, placeholder, secret, multiline,
// choices })`. Browser-safe and zod-agnostic: only the shape zod 4 exposes is read.

/** One field of a form, as `describeFields` reads it from a schema. */
export type DescribedField = {
  key: string;
  /** The field's `title`, else its name made readable (`webhookSecret` → "Webhook secret"). */
  label: string;
  description: string | null;
  placeholder: string | null;
  /** `text`, `long-text` (`multiline: true`), `number`, `switch` (boolean), `choice` (enum), or `other`. */
  kind: 'text' | 'long-text' | 'number' | 'switch' | 'choice' | 'other';
  /** A choice's values with their labels (`choices: { eu: 'Europe' }`, else readable). */
  choices: { value: string; label: string }[] | null;
  /** Never shown again once kept (`secret: true`). */
  secret: boolean;
  /** May stay empty (a field with a default never is). */
  optional: boolean;
  /** The schema's default, when it has one. */
  default?: unknown;
};

type Introspected = {
  safeParse?(value: unknown): { success: boolean; data?: unknown };
  meta?(): Record<string, unknown> | undefined;
  def?: Definition;
  _zod?: { def?: Definition };
  shape?: Record<string, Introspected>;
  options?: readonly unknown[];
};
type Definition = {
  type?: string;
  innerType?: Introspected;
  entries?: Record<string, string | number>;
};

const wrappers = new Set(['optional', 'default', 'prefault', 'nullable', 'readonly', 'catch']);
const definitionOf = (schema: Introspected | undefined) => schema?._zod?.def ?? schema?.def;
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const metaOf = (schema: Introspected) => {
  try {
    const found = schema.meta?.();
    return found && typeof found === 'object' ? found : undefined;
  } catch {
    return undefined;
  }
};

/** Short words that read as capitals: `apiKey` → "API key", `ai` → "AI". */
const capitals = new Set(['ai', 'api', 'id', 'ip', 'mcp', 'sms', 'sso', 'ui', 'url']);

/** `webhookSecret` → "Webhook secret", `apiKey` → "API key": a readable label for a name without a title. */
export function readableName(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.-]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (capitals.has(word) ? word.toUpperCase() : word));
  if (!words.length) return key;
  const first = words[0]!;
  words[0] = first[0]!.toUpperCase() + first.slice(1);
  return words.join(' ');
}

/** The fields of a zod object, in its order; anything else answers none. */
export function describeFields(schema: unknown): DescribedField[] {
  const shape = (schema as Introspected | undefined)?.shape;
  if (!shape || typeof shape !== 'object') return [];
  return Object.entries(shape).map(([key, field]) => {
    // Wrappers (optional, default, …) may carry the meta too; the outer one wins.
    const metas: Record<string, unknown>[] = [];
    let core: Introspected | undefined = field;
    for (let depth = 0; core && depth < 8; depth++) {
      const meta = metaOf(core);
      if (meta) metas.unshift(meta);
      const definition = definitionOf(core);
      if (!definition?.type || !wrappers.has(definition.type)) break;
      core = definition.innerType;
    }
    const meta = Object.assign({}, ...metas) as Record<string, unknown>;
    const type = definitionOf(core)?.type;
    const named =
      meta.choices && typeof meta.choices === 'object'
        ? (meta.choices as Record<string, unknown>)
        : {};
    const values =
      type === 'enum'
        ? (core?.options ?? Object.values(definitionOf(core)?.entries ?? {})).map(String)
        : null;
    // A value of any kind (`z.unknown()`) is typed as text: a reference to other data fits there.
    const kind: DescribedField['kind'] =
      type === 'string' || type === 'unknown' || type === 'any'
        ? meta.multiline === true
          ? 'long-text'
          : 'text'
        : type === 'number' || type === 'int'
          ? 'number'
          : type === 'boolean'
            ? 'switch'
            : values
              ? 'choice'
              : 'other';
    let parsed: { success: boolean; data?: unknown } | undefined;
    try {
      parsed = field.safeParse?.(undefined);
    } catch {
      parsed = undefined;
    }
    // A field with a default always has a value: it is not shown as optional.
    const fallback = parsed?.success === true ? parsed.data : undefined;
    const optional = parsed?.success === true && fallback === undefined;
    return {
      key,
      label: text(meta.title) ?? readableName(key),
      description: text(meta.description),
      placeholder: text(meta.placeholder),
      kind,
      choices: values
        ? values.map((value) => ({ value, label: text(named[value]) ?? readableName(value) }))
        : null,
      secret: meta.secret === true,
      optional,
      ...(fallback !== undefined ? { default: fallback } : {}),
    };
  });
}
