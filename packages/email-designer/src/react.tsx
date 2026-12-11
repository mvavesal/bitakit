'use client';
import { styleEmailBlock } from './brands.js';
import {
  useEffect,
  useMemo,
  useState,
  useRef,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { applyEmailOps, type EmailKinds, type EmailOp, type EmailProblem } from './steps.js';
import { Button } from '@bitakit/ui/components';
import Plus from 'reicon-react/icons/Plus';
import Trash4 from 'reicon-react/icons/Trash4';
import DocumentCopy from 'reicon-react/icons/DocumentCopy';
import Reorder from 'reicon-react/icons/Reorder';
import RotateLeft from 'reicon-react/icons/RotateLeft';
import Undo from 'reicon-react/icons/Undo';
import Redo from 'reicon-react/icons/Redo';
import Floppy from 'reicon-react/icons/Floppy';
import Mobile from 'reicon-react/icons/Mobile';
import Tablet from 'reicon-react/icons/Tablet';
import Monitor from 'reicon-react/icons/Monitor';
import Brush2 from 'reicon-react/icons/Brush2';
import PlayCircle from 'reicon-react/icons/PlayCircle';
import Upload from 'reicon-react/icons/Upload';
import Download from 'reicon-react/icons/Download';
import {
  allBlocks,
  cloneBlock,
  emailZones,
  insertBlock,
  inZone,
  joinZones,
  moveToZone,
  normalizeZones,
  replaceBlock,
  zoneOf,
  zonesOf,
  type EmailZone,
} from './tree.js';
import {
  parseEmailDocument,
  parseEmailBundle,
  variableReferences,
  type SavedEmailComponent,
  type EmailBlock,
  type EmailBlockDefinition,
  type EmailDocument,
} from './index.js';
import {
  composeEmail,
  linkBlock,
  linkedPart,
  usesShared,
  type SharedEmailPart,
  type SharedEmailParts,
} from './shared.js';
import Link21 from 'reicon-react/icons/Link';
import Edit2 from 'reicon-react/icons/Edit2';
import Danger from 'reicon-react/icons/Danger';
export type DesignerKit = {
  /** `initialAreas` / `areas`: where the component can be used (2026-11-11) – starts with the area the block was in. */
  SaveComponent: ComponentType<{
    initialName: string;
    initialIcon?: string;
    initialAreas: EmailZone[];
    onCancel(): void;
    onSave(metadata: {
      name: string;
      description: string;
      icon: string;
      areas: EmailZone[];
    }): void | Promise<void>;
  }>;
  Tooltip: ComponentType<{ label: string; children: ReactElement }>;
  Languages: ComponentType<{
    value: string;
    options: { value: string; label: string }[];
    created: string[];
    demo: boolean;
    onChange(locale: string, copy?: boolean): void;
  }>;
  surfaceClass: string;
  /** `selection`: the selected block (a panel the person hid shows again when it changes to one). */
  Frame: ComponentType<{
    toolbar: ReactNode;
    properties?: ReactNode;
    selection?: string;
    children: ReactNode;
    say(key: string): string;
  }>;
  /** The toolbar's button for the properties panel (2026-11-11: it hides and shows the panel): `current` = the panel would show
   *  exactly this already (the email's own settings); `onShow` makes it so. The host decides what „visible“ means (docked, drawer). */
  PanelToggle: ComponentType<{ label: string; current: boolean; onShow(): void }>;
  Panel: ComponentType<{
    title: string;
    subtitle?: string;
    icon?: string;
    onClose(): void;
    children: ReactNode;
  }>;
  Picker: ComponentType<{
    items: {
      id: string;
      title: string;
      description: string;
      icon?: string;
      tone?: 'muted' | 'primary' | 'info';
      group: string;
    }[];
    onPick(id: string): void;
    full: boolean;
    say(key: string): string;
    children: ReactElement;
  }>;

  SideButton: ComponentType<{ side: 'left' | 'right'; 'aria-label': string; title: string }>;
  DocumentInspector: ComponentType<{
    document: EmailDocument;
    onChange(document: EmailDocument): void;
  }>;
  Content: ComponentType<{
    block: EmailBlock;
    definition: EmailBlockDefinition;
    children?: ReactNode;
  }>;
  Inspector: ComponentType<{
    block: EmailBlock;
    definition: EmailBlockDefinition;
    onChange(block: EmailBlock): void;
  }>;
  Disclosure: ComponentType<{ title: string; children: ReactNode }>;
  /** `tools` null: selectable without a toolbar of its own (a linked header or footer: its steps are in its area's toolbar). */
  Block: ComponentType<{
    id: string;
    selected: boolean;
    label: string;
    tools: ReactNode;
    children: ReactNode;
  }>;
  Sortable: ComponentType<{
    selected: string;
    blocks: EmailBlock[];
    onChange(blocks: EmailBlock[]): void;
    children: ReactNode;
  }>;
  Item: ComponentType<{ id: string; children: ReactNode }>;
  Handle: ComponentType<{ children: ReactNode }>;
  Segmented: ComponentType<{
    value: string;
    onChange(value: string): void;
    label: string;
    iconOnly?: boolean;
    options: { value: string; label: string; icon?: ReactNode }[];
  }>;
  Message: ComponentType<{ children: ReactNode; error?: boolean }>;
  /** A header, body or footer area whose steps float above it in the same toolbar a block has (2026-12-01). */
  Area: ComponentType<{ label: string; selected: boolean; tools: ReactNode; children: ReactNode }>;
  /** One labelled choice (2026-12-01: which component a linked header or footer is). */
  Select: ComponentType<{
    id: string;
    label: string;
    value: string;
    onChange(value: string): void;
    options: { value: string; label: string }[];
  }>;
  render(doc: EmailDocument, definitions: readonly EmailBlockDefinition[]): Promise<string>;
};
/** What an open designer offers its host (2026-11-10): what it shows and its checked steps (actions.ts). The host decides who
 *  may use it; `apply` runs the steps as one undo step in the language being edited. */
export type EmailDesignerSelection = { id: string; kind: string; label: string };
export type EmailDesignerSession = {
  selection?: { get(): EmailDesignerSelection | null; subscribe(listener: () => void): () => void };
  /** `languages`: the content languages this email can have and which exist already (2026-11-11). */
  snapshot(): {
    locale: string;
    document: EmailDocument;
    selected: string;
    languages?: { code: string; exists: boolean }[];
  };
  /** `locale` (2026-11-11, user: „add French language of this email“): another language version takes the steps – one that
   *  does not exist yet starts as a copy of the open one – and the designer switches to it, so the person sees the result. */
  apply(ops: readonly EmailOp[], options?: { locale?: string }): (EmailProblem | null)[];
  check(ops: readonly EmailOp[], options?: { locale?: string }): (EmailProblem | null)[];
  select(id: string): void;
};
export function EmailDesigner({
  initial,
  definitions,
  kit: Kit,
  say,
  languages,
  initialLocale,
  initialVersions,
  onDocumentsChange,
  onEditingLanguageChange,
  initialComponents,
  onSaveComponent,
  onSession,
  shared,
  sharedIn,
  onEditShared,
  areas = true,
  keepComponents = true,
}: {
  /** False while a component is edited: a component is one piece without header, body and footer areas of its own. */
  areas?: boolean;
  /** False where a saved component has no place to stay: keeping a block as a component is not offered. */
  keepComponents?: boolean;
  onSession?(session: EmailDesignerSession | null): void;
  /** The workspace's default header and footer components (2026-11-11): an email that uses them shows them linked in that
   *  area; `onEditShared` opens the component. Absent while a component itself is edited. */
  shared?: SharedEmailParts;
  /** The same per content language (2026-11-11): the email shows each linked component in the language being edited; one
   *  without that version comes in its default language, marked `missing` – the designer says so on it. `onEditShared` gets
   *  the language being edited, so the host can open the component there. */
  sharedIn?: Record<string, SharedEmailParts>;
  onEditShared?(id: string, locale?: string): void;
  initialLocale?: string;
  initialVersions?: Record<string, EmailDocument>;
  initialComponents?: SavedEmailComponent[];
  onDocumentsChange?(documents: Record<string, EmailDocument>): void;
  onEditingLanguageChange?(locale: string): void;
  /** Stores the component; the id it is stored under (so an area can be linked to it) or nothing. */
  onSaveComponent?(component: SavedEmailComponent): Promise<string | void>;
  languages?: {
    options: { value: string; label: string }[];
    defaultLanguage: string;
    demo?: boolean;
  };
  initial: EmailDocument;
  definitions: readonly EmailBlockDefinition[];
  kit: DesignerKit;
  say(key: string): string;
}) {
  type History = { past: EmailDocument[]; current: EmailDocument; future: EmailDocument[] };
  const [locale, setLocale] = useState(
    initialLocale && initialVersions?.[initialLocale]
      ? initialLocale
      : (languages?.defaultLanguage ?? ''),
  );
  const [versions, setVersions] = useState<Record<string, History>>(() =>
    Object.fromEntries(
      Object.entries(initialVersions ?? { [languages?.defaultLanguage ?? '']: initial }).map(
        ([key, current]) => [key, { past: [], current: structuredClone(current), future: [] }],
      ),
    ),
  );
  const history = versions[locale];
  const setHistory = (update: (history: History) => History) =>
    setVersions((all) => ({ ...all, [locale]: update(all[locale]) }));
  const doc = history.current;
  useEffect(() => {
    onDocumentsChange?.(
      Object.fromEntries(Object.entries(versions).map(([key, value]) => [key, value.current])),
    );
  }, [versions, onDocumentsChange]);
  useEffect(() => {
    onEditingLanguageChange?.(locale);
  }, [locale, onEditingLanguageChange]);
  const [selected, select] = useState(doc.blocks[0]?.id ?? '');
  const [mode, setMode] = useState('design');
  const [device, setDevice] = useState('desktop');
  const [library, setLibrary] = useState<SavedEmailComponent[]>(initialComponents ?? []);
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<EmailBlock | null>(null);
  // 2026-11-11 (user: „save a header or footer or a body as a custom component“): a whole area saved as ONE component – its blocks together.
  const [savingArea, setSavingArea] = useState<EmailBlock[] | null>(null);
  // Components saved while this designer is open are linkable at once (beside those the host loaded).
  const [savedParts, setSavedParts] = useState<Record<string, SharedEmailPart>>({});
  const parts = useMemo<SharedEmailParts>(() => {
    const base = sharedIn?.[locale] ?? shared;
    return { ...base, byId: { ...(base?.byId ?? {}), ...savedParts } };
  }, [shared, sharedIn, locale, savedParts]);
  /** „No version in this language“ on a linked component that shows another language's blocks. */
  const noLanguage = (part: SharedEmailPart | undefined) =>
    part?.missing ? (
      <span className="cms-email-missing" title={say('componentNoLanguageHint')}>
        <Danger aria-hidden="true" />
        {say('componentNoLanguage')}
      </span>
    ) : null;
  const fileInput = useRef<HTMLInputElement>(null);
  // The preview frame grows to the email's height (user 2026-11-11: „mini scroll bar … very right side of the preview“), so the
  // stage scrolls – never the email inside its paper. Reading the height needs `allow-same-origin`; scripts stay forbidden.
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const previewSize = useRef<ResizeObserver | null>(null);
  const fitPreview = () => {
    const node = previewFrame.current;
    const inner = node?.contentDocument;
    if (!node || !inner?.documentElement) return;
    node.style.height = '0px';
    node.style.height = `${Math.max(inner.documentElement.scrollHeight, 240)}px`;
  };
  useEffect(() => () => previewSize.current?.disconnect(), []);
  const [importError, setImportError] = useState(false);
  const current = allBlocks(doc.blocks).find((b) => b.id === selected);
  const originalDefinition = definitions.find((d) => d.id === current?.type);
  const definition = useMemo(() => {
    if (!originalDefinition || current?.type !== 'email-blocks.logo') return originalDefinition;
    const choices = (doc.brandStyle?.logoVariants ?? []).map((item) => ({
      value: item.id,
      label: item.name,
    }));
    return {
      ...originalDefinition,
      schema: {
        ...originalDefinition.schema,
        properties: {
          ...originalDefinition.schema.properties,
          variant: {
            type: 'string' as const,
            ...(choices.length ? { enum: choices.map((item) => item.value) } : {}),
          },
        },
      },
      inspector: {
        ...originalDefinition.inspector,
        sections: originalDefinition.inspector.sections.map((section) => ({
          ...section,
          properties: section.properties?.map((property) =>
            property.id === 'variant'
              ? {
                  ...property,
                  choices,
                  editor: 'email-designer.logo-variant',
                  editorPolicy: 'pinned' as const,
                  editorOptions: {
                    variants: (doc.brandStyle?.logoVariants ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                      src: item.src,
                    })),
                  },
                }
              : property,
          ),
        })),
      },
    };
  }, [originalDefinition, current?.type, doc.brandStyle]);
  const references = useMemo(() => variableReferences(composeEmail(doc, parts)), [doc, parts]);
  const change = (next: EmailDocument) =>
    setHistory((h) =>
      JSON.stringify(next) === JSON.stringify(h.current)
        ? h
        : { past: [...h.past.slice(-49), h.current], current: next, future: [] },
    );
  // Every change keeps the areas' rule (tree.ts): only top-level blocks carry one, in the order header, body, footer.
  const setBlocks = (blocks: EmailBlock[]) => change({ ...doc, blocks: normalizeZones(blocks) });
  const zones = zonesOf(doc.blocks);
  /** A new top-level block in its area: the named one, else the area of the block it follows, else the body. */
  const placed = (block: EmailBlock, after: string, zone?: EmailZone) => {
    const anchor = doc.blocks.find((item) => item.id === after);
    return inZone(block, zone ?? (anchor ? zoneOf(anchor) : 'body'));
  };
  type Target = { parent: string; column: number };
  type Beside = { block: EmailBlock; side: 'left' | 'right'; target?: Target };
  const add = (block: EmailBlock, after = selected, target?: Target, zone?: EmailZone) => {
    const next = target ? cloneBlock(block) : placed(cloneBlock(block), after, zone);
    if (allBlocks(doc.blocks).length + allBlocks([next]).length > 100) return;
    setBlocks(
      target
        ? replaceBlock(doc.blocks, target.parent, (parent) => ({
            ...parent,
            children: parent.children!.map((column, i) =>
              i === target.column
                ? after
                  ? insertBlock(column, next, after)
                  : [...column, next]
                : column,
            ),
          }))
        : insertBlock(doc.blocks, next, after),
    );
    select(next.id);
  };
  const addBeside = (block: EmailBlock, beside: Beside) => {
    const next = cloneBlock(block);
    if (allBlocks(doc.blocks).length + allBlocks([next]).length + 1 > 100) return;
    const container = definitions.find((item) => item.container && !item.repeat);
    if (!container) return;
    if (beside.target || beside.block.children) {
      const parent = beside.target
        ? allBlocks(doc.blocks).find((item) => item.id === beside.target!.parent)
        : beside.block;
      if (!parent?.children || parent.children.length >= 3) return;
      const children = [...parent.children];
      const at = beside.target
        ? beside.target.column
        : beside.side === 'left'
          ? 0
          : children.length - 1;
      children.splice(at + (beside.side === 'right' ? 1 : 0), 0, [next]);
      setBlocks(
        replaceBlock(doc.blocks, parent.id, () => ({
          ...parent,
          values: { ...parent.values, columnCount: String(children.length) },
          children,
        })),
      );
    } else {
      const children = beside.side === 'left' ? [[next], [beside.block]] : [[beside.block], [next]];
      setBlocks(
        replaceBlock(doc.blocks, beside.block.id, () => ({
          id: crypto.randomUUID(),
          ...(beside.block.zone ? { zone: beside.block.zone } : {}),
          type: container.id,
          values: { ...container.defaults, columnCount: '2' },
          children,
        })),
      );
    }
    select(next.id);
  };
  const remove = (id: string) => {
    setBlocks(replaceBlock(doc.blocks, id, () => null));
    if (selected === id) select('');
  };
  const update = (next: EmailBlock) => {
    if (next.type === 'email-blocks.logo' && doc.brandStyle)
      next = styleEmailBlock(next, doc.brandStyle);
    if (next.children && next.role !== 'repeat') {
      const count = Number(next.values.columnCount) === 3 ? 3 : 2;
      const children = [...next.children];
      while (children.length < count) children.push([]);
      if (children.length > count) {
        children[count - 1] = [...children[count - 1], ...children.slice(count).flat()];
        children.length = count;
      }
      next = { ...next, children };
    }
    setBlocks(replaceBlock(doc.blocks, next.id, () => next));
  };
  // The session for the host: reads the latest state through a ref, so one registration serves the designer's whole life.
  const kinds: EmailKinds = (type) => {
    const item = definitions.find((definition) => definition.id === type);
    return item
      ? { id: item.id, container: !!item.container, repeat: !!item.repeat, defaults: item.defaults }
      : undefined;
  };
  const blockLabel = current && definition ? say(definition.title) : undefined;
  const blockKind = definition?.inspector.objectKind;
  const selection = useMemo(
    () =>
      mode === 'design' && selected && blockKind && blockLabel
        ? { id: selected, kind: blockKind, label: blockLabel }
        : null,
    [mode, selected, blockKind, blockLabel],
  );
  const observed = useRef(selection);
  const listeners = useRef(new Set<() => void>());
  useEffect(() => {
    if (observed.current === selection) return;
    observed.current = selection;
    for (const notify of listeners.current) notify();
  }, [selection]);
  const live = useRef({ doc, locale, selected, kinds, versions, languages });
  live.current = { doc, locale, selected, kinds, versions, languages };
  /** The document another language's steps start from: that version, or a copy of the open one when it does not exist yet. */
  const baseOf = (target: string) =>
    live.current.versions[target]?.current ?? structuredClone(live.current.doc);
  const other = (options?: { locale?: string }) =>
    options?.locale && options.locale !== live.current.locale ? options.locale : null;
  const allowed = (target: string) =>
    !!live.current.languages?.options.some((option) => option.value === target);
  useEffect(() => {
    if (!onSession) return;
    onSession({
      selection: {
        get: () => observed.current,
        subscribe: (notify) => {
          listeners.current.add(notify);
          return () => {
            listeners.current.delete(notify);
          };
        },
      },
      snapshot: () => ({
        locale: live.current.locale,
        document: live.current.doc,
        selected: live.current.selected,
        ...(live.current.languages
          ? {
              languages: live.current.languages.options.map((option) => ({
                code: option.value,
                exists: !!live.current.versions[option.value],
              })),
            }
          : {}),
      }),
      check: (ops, options) => {
        const target = other(options);
        if (target && !allowed(target)) return ops.map(() => 'unknownLanguage' as const);
        return applyEmailOps(target ? baseOf(target) : live.current.doc, ops, live.current.kinds)
          .results;
      },
      apply: (ops, options) => {
        const target = other(options);
        if (target) {
          if (!allowed(target)) return ops.map(() => 'unknownLanguage' as const);
          const result = applyEmailOps(baseOf(target), ops, live.current.kinds);
          if (result.results.some((answer) => answer === null)) {
            setVersions((all) => ({
              ...all,
              [target]: {
                past: all[target] ? [...all[target].past.slice(-49), all[target].current] : [],
                current: result.doc,
                future: [],
              },
            }));
            setLocale(target);
            select('');
            setMode('design');
          }
          return result.results;
        }
        const result = applyEmailOps(live.current.doc, ops, live.current.kinds);
        if (result.results.some((answer) => answer === null)) {
          // 2026-11-11 (user: „I apply … but it is not being updated inside the designer“ – it was, out of sight, with nothing
          // selected): what was added, else the first block that was changed or moved, is selected – the host's canvas brings a
          // selected block into view. Only when nothing of that kind happened (subject, removal) the selection stays as it is.
          const there = new Set(allBlocks(result.doc.blocks).map((block) => block.id));
          const touched =
            result.added[0] ??
            ops
              .flatMap((op, index) =>
                result.results[index] !== null
                  ? []
                  : op.op === 'update' || op.op === 'move' || op.op === 'zone'
                    ? [op.block]
                    : [],
              )
              .find((block) => there.has(block));
          change(result.doc);
          if (touched) select(touched);
          else if (!there.has(live.current.selected)) select('');
          setMode('design');
        }
        return result.results;
      },
      select: (id) => select(id),
    });
    return () => onSession(null);
  }, [onSession]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mode !== 'preview') return;
    let active = true;
    setBusy(true);
    setHtml('');
    setError('');
    Kit.render(composeEmail(doc, parts), definitions)
      .then((result) => {
        if (active) setHtml(result);
      })
      .catch(() => {
        if (active) {
          setHtml('');
          setError(say('renderError'));
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [doc, definitions, mode, Kit, say, parts]);
  const exportFile = () => {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            languages
              ? {
                  format: 'knight-email-template',
                  version: 1,
                  defaultLanguage: languages.defaultLanguage,
                  languages: Object.fromEntries(
                    Object.entries(versions).map(([key, value]) => [key, value.current]),
                  ),
                }
              : doc,
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'email-template.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  /** The area a new block would land in: named, else the area of the top-level block it is placed beside or inside. */
  const topOf = (id: string) =>
    doc.blocks.find((item) => item.id === id || allBlocks([item]).some((inner) => inner.id === id));
  const areaFor = (
    after: string,
    target?: Target,
    beside?: Beside,
    zone?: EmailZone,
  ): EmailZone => {
    if (zone) return zone;
    const top = topOf(target?.parent ?? beside?.target?.parent ?? beside?.block.id ?? after);
    return top ? zoneOf(top) : 'body';
  };
  const picker = (
    after = selected,
    compact = false,
    target?: Target,
    beside?: Beside,
    zone?: EmailZone,
  ) => (
    <Kit.Picker
      say={say}
      full={allBlocks(doc.blocks).length >= 100}
      items={[
        ...definitions
          .filter(
            (item) =>
              !areas || !item.areas || item.areas.includes(areaFor(after, target, beside, zone)),
          )
          .filter((item) => !(target || beside) || !item.container)
          .map((item) => ({
            id: item.id,
            title: say(item.title),
            description: say(item.description ?? 'pluginBlockHint'),
            icon: item.icon,
            tone: item.group ? ('muted' as const) : ('primary' as const),
            group: say(item.group ?? 'pluginBlocks'),
          })),
        ...library
          .filter(
            (block) =>
              !areas || !block.areas || block.areas.includes(areaFor(after, target, beside, zone)),
          )
          .filter(
            (block) =>
              !(target || beside) ||
              (!block.children &&
                !block.blocks?.some((item) => item.children) &&
                (!beside || !block.blocks || block.blocks.length === 1)),
          )
          .map((block) => ({
            id: block.id,
            title: block.libraryName,
            description: block.description || say('libraryHint'),
            icon: block.icon,
            tone: 'info' as const,
            group: say('library'),
          })),
      ]}
      onPick={(id) => {
        const saved = library.find((b) => b.id === id);
        // 2026-11-11 (user: „every email that using that … should get updated“): in the header and footer a component is LINKED, not
        // copied – the email follows its changes; „Use own“ turns it into the email's own blocks.
        const into = areaFor(after, target, beside, zone);
        if (areas && saved && !target && !beside && into !== 'body' && parts.byId?.[saved.id]) {
          change({ ...doc, shared: { ...doc.shared, [into]: saved.id } });
          select('');
          return;
        }
        // 2026-11-11 (user: „we should use the reference of them, not copying them … if user wants a detached component, then user can
        // detach it“): a saved component added to an area's own list is one LINKED block – the email follows the component;
        // „Detach“ turns it into a copy. Inside a column it is still copied (a component may hold columns itself).
        if (areas && saved && !target && !beside && parts.byId?.[saved.id]) {
          if (allBlocks(doc.blocks).length >= 100) return;
          const link = linkBlock({ id: saved.id, name: saved.libraryName }, into);
          setBlocks(insertBlock(doc.blocks, link, after));
          select(link.id);
          return;
        }
        if (saved?.blocks && !beside) {
          const additions = saved.blocks
            .map(cloneBlock)
            .map((item) => (target ? item : placed(item, after, zone)));
          if (allBlocks(doc.blocks).length + allBlocks(additions).length > 100) return;
          const insert = (items: EmailBlock[]) => {
            let result = items;
            let anchor = after;
            for (const block of additions) {
              result = insertBlock(result, block, anchor);
              anchor = block.id;
            }
            return result;
          };
          setBlocks(
            target
              ? replaceBlock(doc.blocks, target.parent, (parent) => ({
                  ...parent,
                  children: parent.children!.map((column, i) =>
                    i === target.column ? insert(column) : column,
                  ),
                }))
              : insert(doc.blocks),
          );
          select(additions[0]?.id ?? '');
          return;
        }
        const def = definitions.find((d) => d.id === id);
        const block =
          saved ??
          (def
            ? {
                id: '',
                type: def.id,
                values: doc.brandStyle
                  ? styleEmailBlock({ id: '', type: def.id, values: def.defaults }, doc.brandStyle)
                      .values
                  : def.defaults,
                ...(def.repeat
                  ? { role: 'repeat' as const, children: [[]] }
                  : def.container
                    ? { children: [[], []] }
                    : {}),
              }
            : undefined);
        if (block) {
          if (beside) addBeside(block, beside);
          else add(block, after, target, zone);
        }
      }}
    >
      {beside ? (
        <Kit.SideButton
          side={beside.side}
          aria-label={say(beside.side === 'left' ? 'insertLeft' : 'insertRight')}
          title={say(beside.side === 'left' ? 'insertLeft' : 'insertRight')}
        />
      ) : (
        <Button
          data-slot="button"
          type="button"
          variant="ghost"
          size={compact ? 'icon-xs' : 'sm'}
          aria-label={say('addBlock')}
          title={say('addBlock')}
        >
          <Plus />
          {!compact && say('addBlock')}
        </Button>
      )}
    </Kit.Picker>
  );
  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw new Error('size');
      const text = await file.text();
      const bundle = parseEmailBundle(text, definitions);
      if (bundle) {
        if (
          !languages ||
          Object.keys(bundle.languages).some(
            (code) => !languages.options.some((option) => option.value === code),
          )
        )
          throw new Error('locale');
        for (const document of Object.values(bundle.languages))
          await Kit.render(document, definitions);
        setVersions((all) => ({
          ...all,
          ...Object.fromEntries(
            Object.entries(bundle.languages).map(([code, current]) => [
              code,
              {
                past: all[code] ? [...all[code].past, all[code].current] : [],
                current,
                future: [],
              },
            ]),
          ),
        }));
        setLocale(bundle.defaultLanguage);
      } else {
        const next = parseEmailDocument(text, definitions);
        await Kit.render(next, definitions);
        change(next);
      }
      select('');
      setMode('design');
      setImportError(false);
    } catch {
      setImportError(true);
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  const toolbar = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={say('import')}
        onChange={(event) => void importFile(event.target.files?.[0])}
      />
      {/* 2026-11-30 (user): undo, redo, a divider and the settings on the left, as in the workflow designer and on the board;
        the device switch and Design / Preview on the right. */}
      <Kit.Tooltip label={say('undo')}>
        <Button
          data-slot="button"
          variant="ghost"
          size="icon-sm"
          aria-label={say('undo')}
          title={say('undo')}
          disabled={!history.past.length}
          onClick={() =>
            setHistory((h) => ({
              past: h.past.slice(0, -1),
              current: h.past.at(-1)!,
              future: [h.current, ...h.future],
            }))
          }
        >
          <Undo />
        </Button>
      </Kit.Tooltip>
      <Kit.Tooltip label={say('redo')}>
        <Button
          data-slot="button"
          variant="ghost"
          size="icon-sm"
          aria-label={say('redo')}
          title={say('redo')}
          disabled={!history.future.length}
          onClick={() =>
            setHistory((h) => ({
              past: [...h.past, h.current],
              current: h.future[0],
              future: h.future.slice(1),
            }))
          }
        >
          <Redo />
        </Button>
      </Kit.Tooltip>
      <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
      <Kit.PanelToggle
        label={say('emailSettings')}
        current={mode === 'design' && !current}
        onShow={() => {
          setMode('design');
          select('');
        }}
      />
      <span className="flex-1" />
      <Kit.Segmented
        label={say('device')}
        iconOnly
        value={device}
        onChange={setDevice}
        options={[
          { value: 'mobile', label: say('mobile'), icon: <Mobile /> },
          { value: 'tablet', label: say('tablet'), icon: <Tablet /> },
          { value: 'desktop', label: say('desktop'), icon: <Monitor /> },
        ]}
      />
      <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
      <Kit.Segmented
        label={say('view')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'design', label: say('design'), icon: <Brush2 /> },
          { value: 'preview', label: say('preview'), icon: <PlayCircle /> },
        ]}
      />
    </>
  );
  const switchLanguage = (next: string, copy = false) => {
    if (!languages?.options.some((option) => option.value === next)) return;
    setVersions((all) =>
      all[next]
        ? all
        : {
            ...all,
            [next]: {
              past: [],
              current: copy
                ? structuredClone(doc)
                : { ...structuredClone(doc), subject: '', preheader: '', blocks: [] },
              future: [],
            },
          },
    );
    setLocale(next);
    select('');
  };
  const link = current?.role === 'component' ? current : undefined;
  const linkPart = link ? parts.byId?.[String(link.values.component ?? '')] : undefined;
  // 2026-12-01 (user: „when user click on it, then see in property panel … selected header or selected footer, and it's able to
  // change it inside the property panel … stay consistent“): a linked header or footer is selected like a block (`zone:header`,
  // `zone:footer`); the panel says which component it is, offers the others meant for that area, „Edit component“ and „Use own“.
  const zoneSelected =
    areas && (selected === 'zone:header' || selected === 'zone:footer')
      ? (selected.slice(5) as 'header' | 'footer')
      : undefined;
  const zonePart = zoneSelected ? linkedPart(doc, parts, zoneSelected) : undefined;
  const zoneChoices = (zone: 'header' | 'footer') =>
    Object.values(parts.byId ?? {})
      .filter((part) => !part.areas || part.areas.includes(zone))
      .map((part) => ({
        value: part.id,
        label: part.id === parts[zone]?.id ? `${part.name} · ${say('zoneDefault')}` : part.name,
      }));
  /** Link another component; the workspace's default one stays „the default“ (it follows when the default changes). */
  const linkTo = (zone: 'header' | 'footer', id: string) =>
    change({ ...doc, shared: { ...doc.shared, [zone]: id === parts[zone]?.id ? true : id } });
  /** „Use own“: this email keeps its own copy of the area (its blocks become editable here). */
  const takeOwn = (zone: 'header' | 'footer') => {
    const part = linkedPart(doc, parts, zone);
    if (!part) return;
    const own = zonesOf(doc.blocks)[zone];
    change({
      ...doc,
      shared: { ...doc.shared, [zone]: false },
      blocks: own.length
        ? doc.blocks
        : normalizeZones([
            ...doc.blocks,
            ...part.blocks.map(cloneBlock).map((block) => inZone(block, zone)),
          ]),
    });
    select('');
  };
  const detach = () => {
    if (!link || !linkPart) return;
    const own = linkPart.blocks
      .filter((block) => block.role !== 'component')
      .map(cloneBlock)
      .map((block) => inZone(block, zoneOf(link)));
    if (allBlocks(doc.blocks).length - 1 + allBlocks(own).length > 100) return;
    setBlocks(doc.blocks.flatMap((block) => (block.id === link.id ? own : [block])));
    select(own[0]?.id ?? '');
  };
  const properties = (
    <Kit.Panel
      icon={zoneSelected ? 'Category' : definition?.icon}
      title={
        zoneSelected
          ? say(zoneSelected === 'header' ? 'zoneHeader' : 'zoneFooter')
          : link
            ? (linkPart?.name ?? (String(link.values.name ?? '') || say('componentLink')))
            : current && definition
              ? say(definition.title)
              : say('emailSettings')
      }
      onClose={() => select('')}
    >
      {!current && !zoneSelected && languages && (
        <Kit.Languages
          value={locale}
          options={languages.options}
          created={Object.keys(versions)}
          demo={!!languages.demo}
          onChange={switchLanguage}
        />
      )}
      {zoneSelected ? (
        <div className="grid gap-3 px-3 py-3">
          <Kit.Select
            id={`email-zone-${zoneSelected}`}
            label={say('zoneComponent')}
            value={zonePart?.id ?? ''}
            onChange={(value) => linkTo(zoneSelected, value)}
            options={zoneChoices(zoneSelected)}
          />
          <p className="cms-email-caption">{say('sharedHint')}</p>
          {zonePart?.missing && (
            <p className="cms-email-missing">
              <Danger aria-hidden="true" />
              {say('componentNoLanguageHint')}
            </p>
          )}
          {zonePart && (
            <div className="flex flex-wrap gap-1.5">
              {onEditShared && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEditShared(zonePart.id, locale)}
                >
                  <Edit2 aria-hidden="true" />
                  {say(zonePart.missing ? 'componentAddLanguage' : 'sharedEdit')}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => takeOwn(zoneSelected)}
              >
                <DocumentCopy aria-hidden="true" />
                {say('sharedDetach')}
              </Button>
            </div>
          )}
        </div>
      ) : link ? (
        <div className="grid gap-2 px-3 py-3">
          <p className="cms-email-zone-link">
            <Link21 aria-hidden="true" />
            {say('componentLink')}
          </p>
          <p className="cms-email-caption">
            {say(linkPart ? 'componentLinkHint' : 'componentMissing')}
          </p>
          {linkPart?.missing && (
            <p className="cms-email-missing">
              <Danger aria-hidden="true" />
              {say('componentNoLanguageHint')}
            </p>
          )}
          {linkPart && (
            <div className="flex flex-wrap gap-1.5">
              {onEditShared && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEditShared(linkPart.id, locale)}
                >
                  {say(linkPart.missing ? 'componentAddLanguage' : 'sharedEdit')}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={detach}>
                {say('componentDetach')}
              </Button>
            </div>
          )}
        </div>
      ) : current && definition ? (
        <Kit.Inspector key={current.id} block={current} definition={definition} onChange={update} />
      ) : (
        <Kit.DocumentInspector document={doc} onChange={change} />
      )}
      {/* The areas this block may be in (its own rule, plus where it is now); nothing to choose = no switch. */}
      {areas &&
        current &&
        doc.blocks.some((block) => block.id === current.id) &&
        !usesShared(doc, parts, zoneOf(current)) &&
        (() => {
          const choices = emailZones.filter(
            (zone) =>
              zone === zoneOf(current) ||
              !originalDefinition?.areas ||
              originalDefinition.areas.includes(zone),
          );
          return (
            choices.length > 1 && (
              <div className="grid gap-1.5 border-t-(length:--border-width) px-3 py-3">
                <p className="cms-email-caption">{say('area')}</p>
                <Kit.Segmented
                  label={say('area')}
                  value={zoneOf(current)}
                  onChange={(value) =>
                    setBlocks(moveToZone(doc.blocks, current.id, value as EmailZone))
                  }
                  options={choices.map((zone) => ({
                    value: zone,
                    label: say(
                      zone === 'header'
                        ? 'zoneHeader'
                        : zone === 'footer'
                          ? 'zoneFooter'
                          : 'zoneBody',
                    ),
                  }))}
                />
              </div>
            )
          );
        })()}
      {current && (
        <div className="flex items-center gap-1 border-t-(length:--border-width) px-3 py-2">
          {doc.brandStyle && !link && (
            <>
              <Kit.Tooltip label={say('resetStyle')}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={say('resetStyle')}
                  onClick={() => update(styleEmailBlock(current, doc.brandStyle!))}
                >
                  <RotateLeft />
                </Button>
              </Kit.Tooltip>
              <span aria-hidden="true" className="mx-1 h-4 border-l-(length:--border-width)" />
            </>
          )}
          <Kit.Tooltip label={say('duplicate')}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={say('duplicate')}
              onClick={() => add(current)}
            >
              <DocumentCopy />
            </Button>
          </Kit.Tooltip>
          {!link && keepComponents && (
            <Kit.Tooltip label={say('saveComponent')}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={say('saveComponent')}
                onClick={() => setSaving(structuredClone(current))}
              >
                <Floppy />
              </Button>
            </Kit.Tooltip>
          )}
          <Kit.Tooltip label={say('remove')}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              aria-label={say('remove')}
              onClick={() => remove(selected)}
            >
              <Trash4 />
            </Button>
          </Kit.Tooltip>
        </div>
      )}
      {!current && !zoneSelected && (
        <>
          <div className="border-t-(length:--border-width) p-3">
            <Kit.Segmented
              label={say('direction')}
              value={doc.direction}
              onChange={(value) => change({ ...doc, direction: value as 'ltr' | 'rtl' })}
              options={[
                { value: 'ltr', label: 'LTR' },
                { value: 'rtl', label: 'RTL' },
              ]}
            />
          </div>
          <Kit.Disclosure title={say('variables')}>
            <p className="cms-email-caption">{say('variablesHint')}</p>
            {references.map((name) => (
              <code key={name}>{'{{' + name + '}}'}</code>
            ))}
          </Kit.Disclosure>
          <Kit.Disclosure title={say('actions')}>
            <div className="flex flex-col gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => fileInput.current?.click()}
              >
                <Upload />
                {say('import')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={exportFile}
              >
                <Download />
                {say('export')}
              </Button>
            </div>
          </Kit.Disclosure>
        </>
      )}
    </Kit.Panel>
  );
  /** Linked blocks (the workspace's header / footer component) as they look, not editable here. */
  const renderStatic = (blocks: readonly EmailBlock[]): ReactNode =>
    blocks.map((block) => {
      const def = definitions.find((item) => item.id === block.type);
      return (
        <div key={block.id}>
          {!def ? (
            <span className="cms-email-caption">{say('unknown')}</span>
          ) : block.children ? (
            <Kit.Content block={block} definition={def}>
              <div
                className="cms-email-column-grid"
                style={{
                  gridTemplateColumns:
                    device === 'mobile' ? '1fr' : `repeat(${block.children.length},minmax(0,1fr))`,
                }}
              >
                {block.children.map((column, i) => (
                  <div key={i} className="min-w-0 p-2">
                    {renderStatic(column)}
                  </div>
                ))}
              </div>
            </Kit.Content>
          ) : (
            <Kit.Content block={block} definition={def} />
          )}
        </div>
      );
    });
  const renderList = (
    blocks: EmailBlock[],
    target?: Target,
    zone: EmailZone = 'body',
  ): ReactNode => (
    <Kit.Sortable
      selected={blocks.some((b) => b.id === selected) ? selected : ''}
      blocks={blocks}
      onChange={(next) =>
        target
          ? setBlocks(
              replaceBlock(doc.blocks, target.parent, (parent) => ({
                ...parent,
                children: parent.children!.map((column, i) =>
                  i === target.column ? next : column,
                ),
              })),
            )
          : setBlocks(areas ? joinZones({ ...zones, [zone]: next }) : next)
      }
    >
      {blocks.map((block) => {
        const def = definitions.find((d) => d.id === block.type);
        if (block.role === 'component') {
          const part = parts.byId?.[String(block.values.component ?? '')];
          const name = part?.name ?? String(block.values.name ?? '');
          return (
            <Kit.Item key={block.id} id={block.id}>
              <Kit.Block
                id={block.id}
                selected={selected === block.id}
                label={name || say('componentLink')}
                tools={
                  <>
                    <Kit.Handle>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={say('move')}
                        title={say('move')}
                      >
                        <Reorder />
                      </Button>
                    </Kit.Handle>
                    {picker(block.id, true, target)}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={say('remove')}
                      title={say('remove')}
                      onClick={() => remove(block.id)}
                    >
                      <Trash4 />
                    </Button>
                  </>
                }
              >
                <button
                  type="button"
                  className="cms-email-select"
                  aria-label={`${say('select')}: ${name || say('componentLink')}`}
                  aria-pressed={selected === block.id}
                  onClick={() => select(block.id)}
                >
                  <span className="cms-email-component-link">
                    <span className="cms-email-zone-link" title={say('componentLinkHint')}>
                      <Link21 aria-hidden="true" />
                      {name || say('componentLink')}
                    </span>
                    {noLanguage(part)}
                  </span>
                  {part ? (
                    <div className="cms-email-linked" aria-label={name}>
                      {renderStatic(part.blocks)}
                    </div>
                  ) : (
                    <span className="cms-email-caption">{say('componentMissing')}</span>
                  )}
                </button>
              </Kit.Block>
            </Kit.Item>
          );
        }
        return (
          <Kit.Item key={block.id} id={block.id}>
            <Kit.Block
              id={block.id}
              selected={selected === block.id}
              label={say(def?.title ?? block.type)}
              tools={
                <>
                  <Kit.Handle>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={say('move')}
                      title={say('move')}
                    >
                      <Reorder />
                    </Button>
                  </Kit.Handle>
                  {picker(block.id, true, target)}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={say('duplicate')}
                    title={say('duplicate')}
                    onClick={() => add(block, block.id)}
                  >
                    <DocumentCopy />
                  </Button>
                  {keepComponents && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={say('saveComponent')}
                      title={say('saveComponent')}
                      onClick={() => setSaving(structuredClone(block))}
                    >
                      <Floppy />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={say('remove')}
                    title={say('remove')}
                    onClick={() => remove(block.id)}
                  >
                    <Trash4 />
                  </Button>
                </>
              }
            >
              {block.children ? (
                <div className="p-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${say('select')}: ${say(def?.title ?? block.type)}`}
                    aria-pressed={selected === block.id}
                    onClick={() => select(block.id)}
                  >
                    {say(def?.title ?? block.type)}
                  </Button>
                  {block.role === 'repeat' && (
                    <p className="cms-email-caption px-2">
                      {say('repeatHint')} <code>{String(block.values.list ?? '')}</code>
                    </p>
                  )}
                  <Kit.Content block={block} definition={def!}>
                    <div
                      className="cms-email-column-grid"
                      style={{
                        gridTemplateColumns:
                          device === 'mobile'
                            ? '1fr'
                            : `repeat(${block.children.length},minmax(0,1fr))`,
                      }}
                    >
                      {block.children.map((column, i) => (
                        <div key={i} className="min-w-0 p-2">
                          {renderList(column, { parent: block.id, column: i })}
                          {picker('', false, { parent: block.id, column: i })}
                        </div>
                      ))}
                    </div>
                  </Kit.Content>
                </div>
              ) : (
                <button
                  type="button"
                  className="cms-email-select"
                  aria-label={`${say('select')}: ${say(def?.title ?? block.type)}`}
                  aria-pressed={selected === block.id}
                  onClick={() => select(block.id)}
                >
                  {def ? (
                    <Kit.Content block={block} definition={def} />
                  ) : (
                    <span>{say('unknown')}</span>
                  )}
                </button>
              )}
              {selected === block.id &&
                device !== 'mobile' &&
                block.role !== 'repeat' &&
                !(
                  target &&
                  allBlocks(doc.blocks).find((item) => item.id === target.parent)?.role === 'repeat'
                ) &&
                (target
                  ? (allBlocks(doc.blocks).find((item) => item.id === target.parent)?.children
                      ?.length ?? 3) < 3
                  : !block.children || block.children.length < 3) &&
                (['left', 'right'] as const).map((side) => (
                  <span key={side}>{picker('', true, undefined, { block, side, target })}</span>
                ))}
            </Kit.Block>
          </Kit.Item>
        );
      })}
      {!blocks.length && (
        <p className="cms-email-empty" data-zone={target ? undefined : zone}>
          {say(
            target || zone === 'body'
              ? 'empty'
              : zone === 'header'
                ? 'zoneHeaderEmpty'
                : 'zoneFooterEmpty',
          )}
        </p>
      )}
    </Kit.Sortable>
  );
  return (
    <div className="cms-email-designer">
      {importError && <Kit.Message error>{say('importError')}</Kit.Message>}
      <Kit.Frame
        say={say}
        toolbar={toolbar}
        selection={selected}
        properties={mode === 'design' ? properties : undefined}
      >
        <div
          className={`p-3 sm:p-5${mode === 'preview' ? ' cms-email-stage-scroll' : ''}`}
          onClick={(event) => {
            if (
              !(event.target as Element).closest(
                '[data-email-block],button,input,textarea,a,[role="dialog"]',
              )
            )
              select('');
          }}
          style={{
            backgroundColor: /^#[0-9a-f]{6}$/i.test(doc.backgroundColor ?? '')
              ? doc.backgroundColor
              : '#f4f4f5',
          }}
        >
          <div
            className="cms-email-paper"
            style={{
              backgroundColor: /^#[0-9a-f]{6}$/i.test(doc.paperColor ?? '')
                ? doc.paperColor
                : '#ffffff',
              borderRadius: Math.min(96, Math.max(0, Number(doc.paperRadius) || 0)),
            }}
            data-device={device}
            dir={doc.direction}
          >
            {mode === 'preview' ? (
              <>
                {busy && (
                  <p role="status" className="cms-email-caption">
                    {say('rendering')}
                  </p>
                )}
                {error ? (
                  <Kit.Message error>{error}</Kit.Message>
                ) : (
                  <iframe
                    ref={previewFrame}
                    title={say('preview')}
                    sandbox="allow-same-origin"
                    scrolling="no"
                    srcDoc={html}
                    className="cms-email-rendered"
                    onLoad={() => {
                      fitPreview();
                      previewSize.current?.disconnect();
                      const body = previewFrame.current?.contentDocument?.body;
                      if (body && typeof ResizeObserver !== 'undefined') {
                        previewSize.current = new ResizeObserver(fitPreview);
                        previewSize.current.observe(body);
                      }
                    }}
                  />
                )}
              </>
            ) : (
              <>
                {/* 2026-11-11 (user: „areas for header, footer, and the body of the email“): three labelled areas, each with its own
            list and its own „Add block“; a block is moved between them with „Area“ in its properties. */}
                {!areas && (
                  <>
                    <div className="p-3">{renderList(doc.blocks)}</div>
                    <div className="border-t-(length:--border-width) px-3 py-2">{picker()}</div>
                  </>
                )}
                {areas &&
                  emailZones.map((zone) => {
                    const part = linkedPart(doc, parts, zone);
                    const linked = !!part;
                    const standard = zone === 'body' ? undefined : parts[zone];
                    const label = say(
                      zone === 'header'
                        ? 'zoneHeader'
                        : zone === 'footer'
                          ? 'zoneFooter'
                          : 'zoneBody',
                    );
                    return (
                      <section
                        key={zone}
                        className="cms-email-zone"
                        data-email-zone={zone}
                        data-linked={linked || undefined}
                        aria-label={label}
                      >
                        {/* 2026-12-01 (user: „use same style of floating toolbar … for header, footer, body“): the area's steps float above it like
              a block's – on hover, focus, or while the linked header or footer is selected; the area's bar keeps only its name. The
              workspace's default header / footer (2026-11-11) is linked: edit it once for every email, or use this email's own. */}
                        <Kit.Area
                          label={label}
                          selected={selected === `zone:${zone}`}
                          tools={
                            <>
                              {linked && onEditShared && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={say(
                                    part!.missing ? 'componentAddLanguage' : 'sharedEdit',
                                  )}
                                  title={say(part!.missing ? 'componentAddLanguage' : 'sharedEdit')}
                                  onClick={() => onEditShared(part!.id, locale)}
                                >
                                  <Edit2 />
                                </Button>
                              )}
                              {linked && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={say('sharedDetach')}
                                  title={say('sharedDetach')}
                                  onClick={() => takeOwn(zone as 'header' | 'footer')}
                                >
                                  <DocumentCopy />
                                </Button>
                              )}
                              {!linked && standard && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={say(
                                    zone === 'header' ? 'sharedUseHeader' : 'sharedUseFooter',
                                  )}
                                  title={say(
                                    zone === 'header' ? 'sharedUseHeader' : 'sharedUseFooter',
                                  )}
                                  onClick={() => {
                                    change({ ...doc, shared: { ...doc.shared, [zone]: true } });
                                    if (
                                      zonesOf(doc.blocks)[zone].some(
                                        (block) => block.id === selected,
                                      )
                                    )
                                      select('');
                                  }}
                                >
                                  <Link21 />
                                </Button>
                              )}
                              {!linked && zones[zone].length > 0 && onSaveComponent && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={say('saveArea')}
                                  title={say('saveArea')}
                                  onClick={() => {
                                    setSavingArea(
                                      zones[zone].map((block) => structuredClone(block)),
                                    );
                                    setSaving(structuredClone(zones[zone][0]!));
                                  }}
                                >
                                  <Floppy />
                                </Button>
                              )}
                              {!linked && picker('', true, undefined, undefined, zone)}
                            </>
                          }
                        >
                          <div className="cms-email-zone-head">
                            <span className="cms-email-zone-name">{label}</span>
                            {linked ? (
                              <>
                                <span className="cms-email-zone-link" title={say('sharedHint')}>
                                  <Link21 aria-hidden="true" />
                                  {part!.name}
                                </span>
                                {noLanguage(part)}
                              </>
                            ) : (
                              <span className="cms-email-zone-hint">
                                {say(
                                  zone === 'header'
                                    ? 'zoneHeaderHint'
                                    : zone === 'footer'
                                      ? 'zoneFooterHint'
                                      : 'zoneBodyHint',
                                )}
                              </span>
                            )}
                          </div>
                          <div className="cms-email-zone-list">
                            {linked ? (
                              <Kit.Block
                                id={`zone:${zone}`}
                                selected={selected === `zone:${zone}`}
                                label={part!.name}
                                tools={null}
                              >
                                <button
                                  type="button"
                                  className="cms-email-select"
                                  aria-label={`${say('select')}: ${part!.name}`}
                                  aria-pressed={selected === `zone:${zone}`}
                                  onClick={() => select(`zone:${zone}`)}
                                >
                                  <div className="cms-email-linked" aria-label={part!.name}>
                                    {renderStatic(part!.blocks)}
                                  </div>
                                </button>
                              </Kit.Block>
                            ) : (
                              renderList(zones[zone], undefined, zone)
                            )}
                          </div>
                        </Kit.Area>
                      </section>
                    );
                  })}
              </>
            )}
          </div>
        </div>
        <p className="cms-email-caption cms-email-stage-note">
          {mode === 'preview' ? say('previewHint') : say('canvasHint')}
        </p>
      </Kit.Frame>
      {saving && (
        <Kit.SaveComponent
          initialName={
            savingArea
              ? say(
                  zoneOf(savingArea[0]!) === 'header'
                    ? 'zoneHeader'
                    : zoneOf(savingArea[0]!) === 'footer'
                      ? 'zoneFooter'
                      : 'zoneBody',
                )
              : say(definitions.find((d) => d.id === saving.type)?.title ?? saving.type)
          }
          initialIcon={definitions.find((d) => d.id === saving.type)?.icon}
          onCancel={() => {
            setSaving(null);
            setSavingArea(null);
          }}
          initialAreas={[topOf(saving.id) ? zoneOf(topOf(saving.id)!) : 'body']}
          onSave={async (metadata) => {
            const { zone: _zone, ...plain } = saving;
            const component = {
              ...plain,
              id: crypto.randomUUID(),
              libraryName: metadata.name,
              description: metadata.description,
              icon: metadata.icon,
              areas: metadata.areas,
              ...(savingArea && savingArea.length > 1
                ? { blocks: savingArea.map(({ zone: _area, ...block }) => block) }
                : {}),
            };
            const stored = await onSaveComponent?.(component);
            const item = typeof stored === 'string' ? { ...component, id: stored } : component;
            setLibrary((items) => [...items, item]);
            if (typeof stored === 'string')
              setSavedParts((all) => ({
                ...all,
                [stored]: {
                  id: stored,
                  name: metadata.name,
                  blocks: (savingArea && savingArea.length > 1 ? savingArea : [saving]).map(
                    ({ zone: _area, ...block }) => block,
                  ),
                },
              }));
            // A header or footer saved as one component is linked to it at once: this email follows its changes like every other.
            const area = savingArea ? zoneOf(savingArea[0]!) : 'body';
            if (typeof stored === 'string' && savingArea && area !== 'body') {
              setSavedParts((all) => ({
                ...all,
                [stored]: {
                  id: stored,
                  name: metadata.name,
                  blocks: savingArea.map(({ zone: _area, ...block }) => block),
                },
              }));
              change({ ...doc, shared: { ...doc.shared, [area]: stored } });
              select('');
            }
            setSaving(null);
            setSavingArea(null);
          }}
        />
      )}
    </div>
  );
}
