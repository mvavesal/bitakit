'use client';
import { useEffect, useState } from 'react';
import { formatDecimal, parseTypedDecimal } from '../core/decimal.js';
import { getAt, isObject, parsePointer, type JsonObject } from '../core/json.js';
import type { ArraySchema } from '../core/schema.js';
import {
  defineInspectorEditor,
  type InspectorEditorProps,
  type ReactInspectorEditor,
} from './types.js';

// The built-in editors, chosen from the schema when a descriptor names none: text, multiline, number, decimal, switch,
// choice, date, nested object (opens it) and collection (list of items that open). Plugins replace any of them by role.

const shownNumber = (value: unknown, locale: string) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 }).format(value)
    : '';
const textOf = (value: unknown) =>
  typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);

function TextEditor(p: InspectorEditorProps<{ multiline?: boolean; rows?: number }>) {
  const multiline =
    p.options.multiline || (p.schema.type === 'string' && p.schema.format === 'multiline');
  // Clearing the input removes the value (default or missing) unless empty text is a value of its own.
  const preserveEmpty =
    p.schema.type === 'string' &&
    (p.schema.empty ?? 'preserve') === 'preserve' &&
    p.defaultValue === undefined &&
    p.value !== undefined;
  const change = (next: string) => (next === '' && !preserveEmpty ? p.onReset() : p.onChange(next));
  const common = {
    id: p.inputId,
    value: textOf(p.value),
    disabled: p.readOnly,
    invalid: p.invalid,
    placeholder: p.placeholder ?? textOf(p.defaultValue),
    'aria-describedby': p.describedBy,
    spellCheck: false,
  };
  return multiline ? (
    <p.kit.Textarea
      {...common}
      rows={p.options.rows ?? 3}
      onChange={(event) => change(event.target.value)}
    />
  ) : (
    <p.kit.Input
      {...common}
      type="text"
      autoComplete="off"
      onChange={(event) => change(event.target.value)}
    />
  );
}

/** Numbers with stepper and scrub (the host's number field). An empty field removes the value (the default applies). */
function NumberEditor(
  p: InspectorEditorProps<{ prefix?: string; suffix?: string; step?: number }>,
) {
  const schema = p.schema.type === 'integer' || p.schema.type === 'number' ? p.schema : undefined;
  return (
    <p.kit.NumberInput
      id={p.inputId}
      value={typeof p.value === 'number' ? p.value : null}
      locale={p.locale}
      min={schema?.minimum}
      max={schema?.maximum}
      step={p.options.step ?? schema?.step ?? (p.schema.type === 'integer' ? 1 : undefined)}
      integer={p.schema.type === 'integer'}
      prefix={p.options.prefix}
      suffix={p.options.suffix}
      scrubLabel={p.label}
      disabled={p.readOnly}
      invalid={p.invalid}
      describedBy={p.describedBy}
      placeholder={p.placeholder ?? shownNumber(p.defaultValue, p.locale)}
      onChange={(value) => (value === null ? p.onReset() : p.onChange(value))}
    />
  );
}

function ColorEditor(p: InspectorEditorProps) {
  return (
    <p.kit.ColorInput
      id={p.inputId}
      value={typeof p.value === 'string' ? p.value : null}
      disabled={p.readOnly}
      invalid={p.invalid}
      describedBy={p.describedBy}
      labelledBy={p.labelId}
      onChange={(value) => (value === null ? p.onReset() : p.onChange(value))}
    />
  );
}

/** Exact decimals: typed as text, stored as the canonical string; shown padded to the scale while not focused (display only). */
function DecimalEditor(p: InspectorEditorProps) {
  const scale = p.schema.type === 'decimal' ? p.schema.scale : undefined;
  const local = (value: unknown, padded: boolean) =>
    typeof value === 'string' ? formatDecimal(value, p.locale, padded ? scale : undefined) : '';
  const [text, setText] = useState(() => local(p.value, true));
  const [focused, setFocused] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  useEffect(() => {
    if (!focused) {
      setText(local(p.value, true));
      setIncomplete(false);
    }
  }, [p.value, focused]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: string) => {
    setText(next);
    if (!next.trim()) {
      setIncomplete(false);
      p.onReset();
      return;
    }
    const parsed = parseTypedDecimal(next);
    if (parsed === null) {
      setIncomplete(true);
      return;
    }
    setIncomplete(false);
    p.onChange(parsed);
  };
  const hint = `${p.inputId}-incomplete`;
  return (
    <>
      <p.kit.Input
        id={p.inputId}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        disabled={p.readOnly}
        invalid={p.invalid || incomplete}
        placeholder={p.placeholder ?? local(p.defaultValue, true)}
        aria-describedby={
          [p.describedBy, incomplete ? hint : undefined].filter(Boolean).join(' ') || undefined
        }
        onFocus={() => {
          setFocused(true);
          setText(local(p.value, false));
        }}
        onBlur={() => {
          setFocused(false);
          setIncomplete(false);
          setText(local(p.value, true));
        }}
        onChange={(event) => change(event.target.value)}
      />
      {incomplete && (
        <p id={hint} className="mt-1 text-xs leading-4 text-muted-foreground">
          {p.say('inspector.incompleteNumber')}
        </p>
      )}
    </>
  );
}

function SwitchEditor(p: InspectorEditorProps) {
  return (
    <p.kit.Switch
      id={p.inputId}
      checked={p.effective === true}
      disabled={p.readOnly}
      describedBy={p.describedBy}
      onCheckedChange={(value) => p.onChange(value)}
    />
  );
}

/** A few short choices as the segmented control, longer lists as a select (`options.display` forces one). */
function ChoiceEditor(p: InspectorEditorProps<{ display?: 'segmented' | 'select' }>) {
  const values = p.schema.type === 'string' ? (p.schema.enum ?? []) : [];
  const options = values.map((value) => {
    const choice = p.choices.find((item) => item.value === value);
    return {
      value,
      label: choice?.label ?? value,
      ...(choice?.disabled ? { disabled: true } : {}),
      ...(choice?.hint ? { hint: choice.hint } : {}),
    };
  });
  // A choice's icon (descriptor `icon`, resolved by the host's kit) shows in the segmented control.
  const withIcons = options.map((option) => {
    const name = p.choices.find((item) => item.value === option.value)?.icon;
    const icon = name ? p.kit.iconOf?.(name) : null;
    return icon ? { ...option, icon } : option;
  });
  const value = typeof p.effective === 'string' ? p.effective : null;
  const segmented = p.options.display
    ? p.options.display === 'segmented'
    : options.length <= 4 &&
      options.every((option) => option.label.length <= 14 && !option.disabled);
  if (segmented)
    return (
      <p.kit.Segmented
        value={value}
        options={withIcons}
        labelledBy={p.labelId}
        describedBy={p.describedBy}
        disabled={p.readOnly}
        onChange={p.onChange}
      />
    );
  return (
    <p.kit.Select
      id={p.inputId}
      value={value}
      options={options}
      disabled={p.readOnly}
      describedBy={p.describedBy}
      invalid={p.invalid}
      placeholder={p.say('inspector.choose')}
      onChange={p.onChange}
    />
  );
}

function DateEditor(p: InspectorEditorProps) {
  return (
    <p.kit.DateInput
      id={p.inputId}
      value={typeof p.value === 'string' ? p.value : null}
      disabled={p.readOnly}
      describedBy={p.describedBy}
      invalid={p.invalid}
      onChange={(value) => (value === null ? p.onReset() : p.onChange(value))}
    />
  );
}

/** A nested object that opens as the selection (breadcrumb back); shows how many problems wait inside. */
function ObjectEditor(p: InspectorEditorProps) {
  const errors = p.issues.filter((issue) => issue.severity === 'error').length;
  const Next = p.kit.icons.chevronRight;
  return (
    <button
      type="button"
      id={p.inputId}
      aria-describedby={p.describedBy}
      onClick={() => p.open({ path: p.path })}
      className="flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-md border-(length:--border-width) border-input px-2 text-left text-xs outline-none transition-colors hover:bg-muted/50 focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 pointer-coarse:h-11"
    >
      <span className="truncate">{p.say('inspector.open', { label: p.label })}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {errors > 0 && (
          <span className="inline-flex items-center gap-1 text-destructive">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive" />
            {errors}
          </span>
        )}
        <Next aria-hidden="true" className="size-3.5" />
      </span>
    </button>
  );
}

/**
 * A collection: one quiet row per item that opens it as the selection, with up/down and remove where allowed and "Hinzufügen"
 * from the descriptor's template. Items keep their identity; from nine items a search narrows the list.
 */
function CollectionEditor(
  p: InspectorEditorProps<{
    addable?: boolean;
    removable?: boolean;
    sortable?: boolean;
    itemLabelPath?: string;
    template?: JsonObject;
  }>,
) {
  const schema = p.schema as ArraySchema;
  const identity = schema.identity ?? 'id';
  const items = Array.isArray(p.value) ? p.value : [];
  const [query, setQuery] = useState('');
  const labelPath = p.options.itemLabelPath;
  const labelOf = (item: unknown) => {
    const named = isObject(item as never)
      ? labelPath
        ? getAt(item as JsonObject, parsePointer(labelPath))
        : ((item as JsonObject).label ?? (item as JsonObject).name ?? (item as JsonObject).title)
      : undefined;
    return typeof named === 'string' && named.trim() ? named : p.say('inspector.unnamed');
  };
  const shown = items
    .map((item, index) => ({
      item,
      index,
      id: isObject(item) ? String(item[identity] ?? '') : '',
      label: labelOf(item),
    }))
    .filter(
      (entry) =>
        !query.trim() || entry.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    );
  const {
    up: Up,
    down: Down,
    remove: Remove,
    add: Add,
    chevronRight: Next,
    search: Search,
  } = p.kit.icons;
  const add = () => {
    const id = `${identity === 'id' ? 'item' : identity}-${Date.now().toString(36)}`;
    p.apply([{ op: 'insert', path: '', value: { ...(p.options.template ?? {}), [identity]: id } }]);
  };
  const problems = (index: number) =>
    p.issues.filter(
      (issue) =>
        issue.severity === 'error' &&
        issue.paths.some((path) => path === `/${index}` || path.startsWith(`/${index}/`)),
    ).length;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {items.length > 8 && (
        <label className="flex h-8 items-center gap-1.5 rounded-md border-(length:--border-width) border-input px-2 text-xs focus-within:ring-(length:--focus-ring-width) focus-within:ring-ring/50">
          <Search aria-hidden="true" className="size-3.5 text-muted-foreground" />
          <span className="sr-only">{p.say('inspector.search')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={p.say('inspector.search')}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
      )}
      {items.length === 0 && (
        <p className="py-1 text-xs text-muted-foreground">{p.say('inspector.itemsNone')}</p>
      )}
      {query.trim() && !shown.length && (
        <p className="py-1 text-xs text-muted-foreground">
          {p.say('inspector.noMatch', { query: query.trim() })}
        </p>
      )}
      <ul aria-label={p.label} className="flex min-w-0 flex-col">
        {shown.map(({ id, index, label }) => {
          const count = problems(index);
          return (
            <li
              key={id || index}
              className="group/item flex min-w-0 items-center gap-0.5 rounded-md hover:bg-muted/50"
            >
              <button
                type="button"
                onClick={() => p.open({ collection: p.path, id })}
                aria-label={p.say('inspector.open', { label })}
                className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-xs outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 pointer-coarse:h-11"
              >
                <span className="truncate">{label}</span>
                {count > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-destructive">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive" />
                    {count}
                  </span>
                )}
                <Next
                  aria-hidden="true"
                  className="ml-auto size-3.5 shrink-0 text-muted-foreground"
                />
              </button>
              {p.options.sortable !== false && !p.readOnly && (
                <>
                  <p.kit.IconButton
                    label={p.say('inspector.moveUp', { label })}
                    disabled={index === 0}
                    onClick={() => p.apply([{ op: 'move', path: '', id, to: index - 1 }])}
                  >
                    <Up aria-hidden="true" />
                  </p.kit.IconButton>
                  <p.kit.IconButton
                    label={p.say('inspector.moveDown', { label })}
                    disabled={index === items.length - 1}
                    onClick={() => p.apply([{ op: 'move', path: '', id, to: index + 1 }])}
                  >
                    <Down aria-hidden="true" />
                  </p.kit.IconButton>
                </>
              )}
              {p.options.removable !== false && !p.readOnly && (
                <p.kit.IconButton
                  label={p.say('inspector.remove', { label })}
                  onClick={() => p.apply([{ op: 'remove', path: '', id }])}
                >
                  <Remove aria-hidden="true" />
                </p.kit.IconButton>
              )}
            </li>
          );
        })}
      </ul>
      {p.options.addable !== false && !p.readOnly && (
        <div>
          <p.kit.Button onClick={add}>
            <Add aria-hidden="true" className="size-3.5" />
            {p.say('inspector.add')}
          </p.kit.Button>
        </div>
      )}
    </div>
  );
}

const editor = (
  id: string,
  accepts: ReactInspectorEditor['accepts'],
  component: ReactInspectorEditor['component'],
  layout?: 'stacked' | 'inline',
) =>
  ({
    ...defineInspectorEditor({
      id,
      contractVersion: 1,
      accepts,
      component,
      ...(layout ? { layout } : {}),
    }),
    id,
  }) as ReactInspectorEditor;
export const builtInEditors: ReactInspectorEditor[] = [
  editor('inspector.text', { type: 'string' }, TextEditor),
  editor(
    'inspector.multiline',
    { type: 'string' },
    (props) => <TextEditor {...props} options={{ ...props.options, multiline: true }} />,
    'stacked',
  ),
  editor('inspector.number', { type: ['integer', 'number'] }, NumberEditor),
  editor('inspector.color', { type: 'string', format: 'color' }, ColorEditor),
  editor('inspector.decimal', { type: 'decimal' }, DecimalEditor),
  editor('inspector.switch', { type: 'boolean' }, SwitchEditor, 'inline'),
  editor('inspector.choice', { type: 'string' }, ChoiceEditor),
  editor('inspector.date', { type: 'string' }, DateEditor),
  editor('inspector.object', { type: 'object' }, ObjectEditor),
  editor('inspector.collection', { type: 'array' }, CollectionEditor, 'stacked'),
];
