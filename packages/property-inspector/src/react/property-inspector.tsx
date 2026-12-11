'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  applyProperties,
  assistableKind,
  checkProperties,
  derivedSections,
  describeObject,
  writableAt,
} from '../core/assist.js';
import type { PropertyDescriptor, SectionDescriptor } from '../core/definitions.js';
import {
  InspectorError,
  getAt,
  isUnder,
  parsePointer,
  relativeTo,
  type JsonPointer,
  type JsonValue,
} from '../core/json.js';
import { evaluateCondition, schemaAt, type ValueSchema } from '../core/schema.js';
import type { ChildTarget, InspectableObject, ObjectSnapshot } from '../core/session.js';
import { effectiveValue, type ValidationIssue } from '../core/validate.js';
import { useInspectorContext, useInspectorSnapshot } from './context.js';
import type { InspectorEditorComponent } from './types.js';

const humanize = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/^./, (char) => char.toUpperCase());
const issuesAt = (issues: ValidationIssue[], path: JsonPointer) =>
  issues.flatMap((issue) => {
    const paths = issue.paths
      .filter((item) => isUnder(item, path))
      .map((item) => relativeTo(item, path));
    return paths.length ? [{ ...issue, paths }] : [];
  });

/**
 * The Property Inspector: shows the selected object's properties in compact sections and edits them through the editors the
 * registry resolves. It has no fixed position and no outer scroll area; it adapts to its container's width (stacked below
 * 360px, label/control rows from 360px, two-column sections from 640px). Nested objects and collection items open as the
 * selection with a breadcrumb back; everything stays one draft of the same session.
 */
export function PropertyInspector({
  object,
  className = '',
  onSelect,
}: {
  object: InspectableObject;
  className?: string;
  onSelect?(object: InspectableObject): void;
}) {
  const [selected, setSelected] = useState(object);
  const [root, setRoot] = useState(object);
  if (root !== object) {
    setRoot(object);
    setSelected(object);
  }
  const current = onSelect ? object : selected;
  const select = (next: InspectableObject) => (onSelect ? onSelect(next) : setSelected(next));
  // Open sections are remembered per section id while the selection changes (another field shows its sections as before).
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const { open: openInspectors } = useInspectorContext();
  const touch = () => openInspectors?.touch(current.key);
  return (
    <div
      data-slot="property-inspector"
      onPointerDownCapture={touch}
      onFocusCapture={touch}
      className={`@container/inspector flex min-w-0 flex-col text-xs ${className}`}
    >
      <ObjectPanel
        key={current.key}
        object={current}
        onSelect={select}
        open={open}
        setOpen={setOpen}
      />
    </div>
  );
}

function ObjectPanel({
  object,
  onSelect,
  open,
  setOpen,
}: {
  object: InspectableObject;
  onSelect(object: InspectableObject): void;
  open: Record<string, boolean>;
  setOpen(update: (state: Record<string, boolean>) => Record<string, boolean>): void;
}) {
  const { registry, kit, say, bindings, open: openInspectors } = useInspectorContext();
  const snapshot = useInspectorSnapshot(object);
  const [failure, setFailure] = useState<string | null>(null);
  // While it is on screen, the Inspector reports the object it shows (core/open.ts), read and changed with the same rules.
  const assist = useRef({ registry, say, bindings });
  assist.current = { registry, say, bindings };
  useEffect(
    () =>
      openInspectors?.register({
        key: object.key,
        describe: () => describeObject(object, assist.current),
        check: (changes) => checkProperties(object, assist.current, changes),
        apply: (changes) => applyProperties(object, assist.current, changes),
      }),
    [openInspectors, object],
  );
  const schema = object.schema();
  const descriptor = registry.descriptor(object.kind, object.presentation());
  const sections = descriptor?.sections.length ? descriptor.sections : derivedSections(schema);
  const effective = schema ? effectiveValue(schema, snapshot.values) : snapshot.values;
  const labelOf = (view: InspectableObject): string => {
    if (!view.parent) {
      const d = registry.descriptor(view.kind);
      return d?.title ?? (d?.titleKey ? say(d.titleKey) : view.ref.id);
    }
    const d = registry.descriptor(view.kind);
    const values = view.read().values;
    const named = d?.labelPath
      ? getAt(values, parsePointer(d.labelPath))
      : (values.label ?? values.name ?? values.title);
    if (typeof named === 'string' && named.trim()) return named;
    return view.locator && 'path' in view.locator
      ? humanize(parsePointer(view.locator.path).at(-1) ?? '')
      : say('inspector.unnamed');
  };
  const chain: InspectableObject[] = [];
  for (let view: InspectableObject | null = object; view; view = view.parent) chain.unshift(view);
  const apply: InspectableObject['apply'] = (changes, source) => {
    try {
      object.apply(changes, source);
      setFailure(null);
    } catch (error) {
      setFailure(error instanceof InspectorError ? error.message : String(error));
    }
  };
  const covered = new Set<string>();
  const rendered = sections.map((section) => {
    const visible = section.properties.filter(
      (property) => !property.visibleWhen || evaluateCondition(property.visibleWhen, effective),
    );
    for (const property of section.properties) covered.add(property.path);
    if (section.visibleWhen && !evaluateCondition(section.visibleWhen, effective)) return null;
    const errors = new Set(
      snapshot.issues.filter(
        (issue) =>
          issue.severity === 'error' &&
          issue.paths.some((path) => visible.some((property) => isUnder(path, property.path))),
      ),
    );
    const shared = snapshot.issues.filter(
      (issue) =>
        issue.paths.length > 1 &&
        issue.paths.some((path) => visible.some((property) => isUnder(path, property.path))),
    );
    const isOpen = open[section.id] ?? (errors.size > 0 || (section.defaultOpen ?? true));
    const title = section.title ?? (section.titleKey ? say(section.titleKey) : undefined);
    const body = (
      <div className="grid min-w-0 grid-cols-2 gap-x-2 gap-y-3 px-4 pt-1 pb-4">
        {shared.length > 0 && (
          <div className="col-span-2">
            {shared.map((issue, i) => (
              <kit.Message key={i} tone={issue.severity === 'error' ? 'error' : 'warning'}>
                {say(issue.messageKey, issue.args)}
              </kit.Message>
            ))}
          </div>
        )}
        {visible.map((property) => (
          <PropertyRow
            key={property.id}
            object={object}
            snapshot={snapshot}
            property={property}
            schema={schema}
            apply={apply}
            onOpen={(target) => onSelect(object.selectChild(target))}
            sectionTitle={visible.length === 1 ? title : undefined}
            half={(property.span ?? (section.columns === 2 ? 'half' : 'full')) === 'half'}
          />
        ))}
      </div>
    );
    return (
      <section
        key={section.id}
        aria-label={title}
        className={`border-b-(length:--border-width) last:border-b-0 ${title ? '' : 'pt-3'}`}
      >
        {title && (
          <InspectorSectionHeading
            title={title}
            open={isOpen}
            collapsible={section.collapsible !== false}
            onToggle={() => setOpen((state) => ({ ...state, [section.id]: !isOpen }))}
            badge={<Badge count={errors.size} say={say} />}
            help={section.help ?? (section.helpKey ? say(section.helpKey) : undefined)}
          />
        )}
        {(isOpen || !title) && body}
      </section>
    );
  });
  const unknown =
    schema?.type === 'object'
      ? Object.keys(snapshot.values).filter((key) => !Object.hasOwn(schema.properties, key))
      : [];
  const stray = snapshot.issues.filter(
    (issue) => !issue.paths.some((path) => [...covered].some((prefix) => isUnder(path, prefix))),
  );
  return (
    <>
      {chain.length > 1 && (
        <nav
          aria-label={say('inspector.path')}
          className="flex min-w-0 flex-wrap items-center gap-1 border-b-(length:--border-width) px-3 py-2"
        >
          {chain.map((view, i) =>
            i < chain.length - 1 ? (
              <span key={view.key} className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelect(view)}
                  className="truncate rounded text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
                >
                  {labelOf(view)}
                </button>
                <kit.icons.chevronRight
                  aria-hidden="true"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              </span>
            ) : (
              <span key={view.key} aria-current="page" className="truncate font-semibold">
                {labelOf(view)}
              </span>
            ),
          )}
        </nav>
      )}
      {snapshot.state === 'loading' && !Object.keys(snapshot.values).length && (
        <p role="status" className="px-3 py-4 text-muted-foreground">
          {say('inspector.loading')}
        </p>
      )}
      {snapshot.missing && (
        <div className="p-3">
          <kit.Message tone="neutral">{say('inspector.missing')}</kit.Message>
        </div>
      )}
      {failure && (
        <div className="p-3">
          <kit.Message tone="error">{failure}</kit.Message>
        </div>
      )}
      {snapshot.notices.length > 0 && (
        <div className="flex flex-col gap-1.5 px-4 pt-3">
          {snapshot.notices.map((notice, i) => (
            <kit.Message key={i} tone={notice.tone}>
              {notice.text}
            </kit.Message>
          ))}
        </div>
      )}
      {stray.length > 0 && (
        <div className="flex flex-col gap-1.5 p-3">
          {stray.map((issue, i) => (
            <kit.Message key={i} tone={issue.severity === 'error' ? 'error' : 'warning'}>
              {say(issue.messageKey, issue.args)}
            </kit.Message>
          ))}
        </div>
      )}
      {!snapshot.missing && rendered}
      {unknown.length > 0 && (
        <section className="px-3 py-2">
          <p className="flex items-center gap-1.5 font-semibold">
            {say('inspector.unknownData')}
            <kit.Help label={say('inspector.unknownData')}>
              {say('inspector.unknownDataHelp')}
            </kit.Help>
          </p>
          <pre className="mt-1 overflow-x-auto rounded-md bg-muted/50 p-2 font-mono text-[11px] leading-4 text-muted-foreground">
            {JSON.stringify(
              Object.fromEntries(unknown.map((key) => [key, snapshot.values[key]])),
              null,
              2,
            )}
          </pre>
        </section>
      )}
      {snapshot.validating && (
        <p role="status" className="px-3 pb-2 text-muted-foreground">
          {say('inspector.validating')}
        </p>
      )}
    </>
  );
}

function Badge({
  count,
  say,
}: {
  count: number;
  say: (key: string, args?: Record<string, string | number>) => string;
}) {
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-normal text-destructive">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive" />
      {count}
      <span className="sr-only">
        {count === 1 ? say('inspector.sectionIssue') : say('inspector.sectionIssues', { count })}
      </span>
    </span>
  );
}

function PropertyRow({
  object,
  snapshot,
  property,
  schema,
  apply,
  onOpen,
  sectionTitle,
  half,
}: {
  object: InspectableObject;
  snapshot: ObjectSnapshot;
  property: PropertyDescriptor;
  schema: ValueSchema | undefined;
  sectionTitle?: string;
  half: boolean;
  apply: InspectableObject['apply'];
  onOpen(target: ChildTarget): void;
}) {
  const { registry, kit, bindings, say, locale, propertyTools: Tools } = useInspectorContext();
  const base = useId();
  const inputId = `${base}-input`;
  const labelId = `${base}-label`;
  const hintId = `${base}-hint`;
  const path = property.path;
  const segments = parsePointer(path);
  const node = schemaAt(schema, segments);
  const label =
    property.label ??
    (property.labelKey
      ? say(property.labelKey)
      : (node?.title ?? humanize(segments.at(-1) ?? property.id)));
  if (!node) return null;
  const value = getAt(snapshot.values, segments) as JsonValue | undefined;
  const defaultValue = node.default;
  const resolution = registry.resolveEditor(property, node, bindings);
  const issues = issuesAt(snapshot.issues, path);
  // Issues of several properties (an ordered range) stand once in the section summary; the inputs only turn red.
  const own = snapshot.issues.filter(
    (issue) => issue.paths.length === 1 && issue.paths[0] === path,
  );
  const typeMissing = issues.some((issue) => issue.code === 'valueType.missing');
  const busy =
    snapshot.state === 'saving' || snapshot.state === 'loading' || Boolean(snapshot.uncertain);
  const reason =
    snapshot.readOnlyReasons[path] ??
    property.readOnlyReason ??
    (property.readOnlyReasonKey ? say(property.readOnlyReasonKey) : undefined) ??
    (!resolution.editor
      ? say(`inspector.${resolution.readOnlyReason}`, { role: resolution.role })
      : undefined);
  const locked =
    !writableAt(snapshot, path) ||
    Boolean(node.readOnly) ||
    !resolution.editor ||
    typeMissing ||
    Boolean(
      property.readOnlyReason || property.readOnlyReasonKey || snapshot.readOnlyReasons[path],
    );
  const origin = snapshot.origins[path];
  const canReset =
    !locked &&
    !busy &&
    value !== undefined &&
    (defaultValue !== undefined
      ? JSON.stringify(value) !== JSON.stringify(defaultValue)
      : Boolean(property.clearable));
  const help = property.help ?? (property.helpKey ? say(property.helpKey) : undefined);
  const notes = snapshot.notes.filter((note) => note.path === path);
  const lines: ReactNode[] = [
    ...own.map((issue, i) => (
      <span
        key={`i${i}`}
        role={issue.severity === 'error' ? 'alert' : undefined}
        className={
          issue.severity === 'error' ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'
        }
      >
        {say(issue.messageKey, issue.args)}
      </span>
    )),
    ...notes.map((note, i) => <span key={`n${i}`}>{say(note.messageKey, note.args)}</span>),
    ...(origin?.kind === 'inherited' && origin.source
      ? [
          <span key="o">
            {say('inspector.origin.inherited')}: {origin.source}
          </span>,
        ]
      : []),
  ];
  const Editor = resolution.editor?.component as InspectorEditorComponent | undefined;
  const set = (next: JsonValue) => apply([{ op: 'set', path, value: next }]);
  const reset = () => apply([{ op: 'reset', path }]);
  const Reset = kit.icons.reset;
  const Lock = kit.icons.lock;
  const inline = resolution.editor?.layout === 'inline';
  // 'captioned': the editor's own first row carries this caption beside its controls (2026-11-13, user: „2 times same titles“).
  const captioned = resolution.editor?.layout === 'captioned';
  const changed =
    origin?.kind === 'value' &&
    defaultValue !== undefined &&
    JSON.stringify(value) !== JSON.stringify(defaultValue);
  // The host's tools for this property (e.g. „ask the assistant“): only where a helper may set it, out of sight until the
  // row is hovered or holds the focus – the panel stays calm.
  const toolKind = Tools && !locked && !busy ? assistableKind(property, node) : null;
  const caption = (
    <>
      <label
        id={labelId}
        htmlFor={inputId}
        className={
          property.hideLabel
            ? 'sr-only'
            : 'min-w-0 break-words text-pretty text-xs text-muted-foreground'
        }
      >
        {label}
        {changed && <span className="sr-only"> ({say('inspector.origin.value')})</span>}
      </label>
      {changed && (
        <span
          aria-hidden="true"
          title={say('inspector.origin.value')}
          className="size-1.5 shrink-0 rounded-full bg-primary"
        />
      )}
      {help && <kit.Help label={label}>{help}</kit.Help>}
      {locked && (
        <kit.Tooltip content={reason ?? say('inspector.readOnly')}>
          <span
            tabIndex={0}
            role="img"
            aria-label={reason ?? say('inspector.readOnly')}
            className="inline-flex shrink-0 rounded text-muted-foreground outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
          >
            <Lock aria-hidden="true" className="size-3.5" />
          </span>
        </kit.Tooltip>
      )}
      {Tools && toolKind && (
        <span
          className={`${canReset ? '' : 'ml-auto '}flex shrink-0 opacity-0 transition-opacity group-hover/property:opacity-100 group-focus-within/property:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none`}
        >
          <Tools object={object.key} path={path} label={label} kind={toolKind} />
        </span>
      )}
      {canReset && (
        <span className={`${Tools && toolKind ? '' : 'ml-auto '}flex shrink-0`}>
          <kit.IconButton
            label={say(defaultValue !== undefined ? 'inspector.resetValue' : 'inspector.clear', {
              label,
            })}
            onClick={reset}
            className="size-6 [&_svg]:size-3.5"
          >
            <Reset aria-hidden="true" />
          </kit.IconButton>
        </span>
      )}
    </>
  );
  const editor = Editor ? (
    <Editor
      value={value}
      effective={value ?? defaultValue}
      defaultValue={defaultValue}
      onChange={set}
      onReset={reset}
      apply={(changes) =>
        apply(changes.map((change) => ({ ...change, path: `${path}${change.path}` })))
      }
      schema={node}
      options={{
        ...property.editorOptions,
        ...(property.itemLabelPath ? { itemLabelPath: property.itemLabelPath } : {}),
        ...(property.template ? { template: property.template } : {}),
      }}
      choices={(property.choices ?? []).map((choice) => ({
        value: choice.value,
        label: choice.label ?? (choice.labelKey ? say(choice.labelKey) : choice.value),
        ...(choice.icon ? { icon: choice.icon } : {}),
        ...(choice.disabled ? { disabled: true } : {}),
        ...(choice.hint ? { hint: choice.hint } : {}),
      }))}
      issues={issues}
      invalid={issues.some((issue) => issue.severity === 'error')}
      readOnly={locked || busy}
      disabledReason={reason}
      label={label}
      inputId={inputId}
      labelId={labelId}
      describedBy={lines.length ? hintId : undefined}
      placeholder={
        property.placeholder ?? (property.placeholderKey ? say(property.placeholderKey) : undefined)
      }
      path={path}
      object={object}
      open={onOpen}
      kit={kit}
      say={say}
      locale={locale}
      caption={
        <span
          className={`flex min-w-0 flex-1 items-center gap-1 ${sectionTitle === label || property.hideLabel ? '[&>label]:sr-only' : ''}`}
        >
          {caption}
        </span>
      }
    />
  ) : (
    <p
      id={inputId}
      className="flex min-h-8 items-center rounded-md bg-muted/50 px-2 font-mono text-[11px] text-muted-foreground"
    >
      {value === undefined ? '—' : JSON.stringify(value)}
    </p>
  );
  return (
    <div
      className={`group/property flex min-w-0 flex-col gap-1.5 ${half ? 'col-span-2 @min-[18rem]/inspector:col-span-1' : 'col-span-2'}`}
    >
      {inline ? (
        <div className="flex min-h-8 min-w-0 items-center gap-1.5 pointer-coarse:min-h-11">
          <div className="flex min-w-0 flex-1 items-center gap-1">{caption}</div>
          <div className="shrink-0">{editor}</div>
        </div>
      ) : captioned ? (
        <div className="min-w-0">{editor}</div>
      ) : (
        <>
          <div
            className={`flex min-h-6 min-w-0 items-center gap-1 ${sectionTitle === label || property.hideLabel ? 'sr-only' : ''}`}
          >
            {caption}
          </div>
          <div className="min-w-0">{editor}</div>
        </>
      )}
      {lines.length > 0 && (
        <p id={hintId} className="flex flex-col gap-0.5 text-xs leading-4 text-muted-foreground">
          {lines}
        </p>
      )}
    </div>
  );
}

/** Shared section heading for Inspector properties and host-provided information sections. */
export function InspectorSectionHeading({
  title,
  open,
  onToggle,
  collapsible = true,
  badge,
  help,
}: {
  title: string;
  open: boolean;
  onToggle(): void;
  collapsible?: boolean;
  badge?: ReactNode;
  help?: ReactNode;
}) {
  const { kit } = useInspectorContext();
  return (
    <h3 className="flex h-11 items-center gap-1 pr-2 pl-4">
      {!collapsible ? (
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{title}</span>
          {badge}
        </span>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="-ml-1 flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-md pl-1 text-left text-sm font-semibold outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 pointer-coarse:h-11"
        >
          <span className="truncate">{title}</span>
          {badge}
        </button>
      )}
      {help && <kit.Help label={title}>{help}</kit.Help>}
      {collapsible && (
        <kit.IconButton label={title} onClick={onToggle} className="size-7">
          <kit.icons.chevronDown
            aria-hidden="true"
            className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${open ? '' : '-rotate-90'}`}
          />
        </kit.IconButton>
      )}
    </h3>
  );
}
