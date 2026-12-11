import type { JsonObject } from '@bitakit/property-inspector';
import type { EmailBlock, EmailDocument } from './index.js';
import {
  allBlocks,
  cloneBlock,
  insertBlock,
  inZone,
  moveToZone,
  normalizeZones,
  replaceBlock,
  zoneOf,
  type EmailZone,
} from './tree.js';

// Every change to an email document as one plain function (2026-11-10): the designer and whoever works with an open designer
// (the host decides who) use the same checked steps – at most 100 blocks, no column block inside another, at most 3 columns.
// Pure: the designer commits the result as one undo step. No app imports (package rule).

/** What the steps need to know about a block type. */
/** `repeat`: a container with ONE list of blocks, repeated per item of a list (repeat.ts). */
export type EmailKind = { id: string; container: boolean; defaults: JsonObject; repeat?: boolean };
export type EmailKinds = (type: string) => EmailKind | undefined;
/** `zone`: the area of a top-level block (header, body, footer; default body). */
export type EmailBlockSpec = {
  ref: string;
  type: string;
  values?: JsonObject;
  columns?: EmailBlockSpec[][];
  zone?: EmailZone;
};
export type EmailOp =
  | {
      op: 'add';
      type: string;
      values?: JsonObject;
      after?: string;
      parent?: string;
      column?: number;
      ref?: string;
      zone?: EmailZone;
    }
  | { op: 'zone'; block: string; zone: EmailZone }
  | { op: 'remove'; blocks: string[] }
  | { op: 'update'; block: string; values: JsonObject }
  | { op: 'move'; block: string; after: string | null }
  | { op: 'duplicate'; blocks: string[] }
  | {
      op: 'document';
      subject?: string;
      preheader?: string;
      direction?: 'ltr' | 'rtl';
      backgroundColor?: string;
      paperColor?: string;
    }
  | { op: 'rebuild'; blocks: EmailBlockSpec[] };
export type EmailProblem =
  | 'missingBlock'
  | 'unknownType'
  | 'tooMany'
  | 'nested'
  | 'missingColumn'
  | 'empty'
  | 'unknownLanguage';

const limit = 100;
const findBlock = (doc: EmailDocument, id: string) =>
  allBlocks(doc.blocks).find((block) => block.id === id);
/** The block whose column holds `id` (null: top level). */
const holderOf = (blocks: EmailBlock[], id: string): EmailBlock | null => {
  for (const block of blocks)
    for (const column of block.children ?? []) {
      if (column.some((child) => child.id === id)) return block;
      const deeper = holderOf(column, id);
      if (deeper) return deeper;
    }
  return null;
};
const newBlock = (kind: EmailKind, values?: JsonObject): EmailBlock => ({
  id: '',
  type: kind.id,
  values: { ...structuredClone(kind.defaults), ...(values ?? {}) },
  ...(kind.repeat
    ? { role: 'repeat' as const, children: [[]] }
    : kind.container
      ? { children: [[], []] }
      : {}),
});

function applyOne(
  doc: EmailDocument,
  op: EmailOp,
  kinds: EmailKinds,
  refs: Map<string, string>,
): { doc: EmailDocument; problem?: EmailProblem; added?: string[] } {
  const id = (name: string) => refs.get(name) ?? name;
  const count = allBlocks(doc.blocks).length;
  switch (op.op) {
    case 'add': {
      const kind = kinds(op.type);
      if (!kind) return { doc, problem: 'unknownType' };
      if (count + 1 > limit) return { doc, problem: 'tooMany' };
      const block = cloneBlock(newBlock(kind, op.values));
      if (op.ref) refs.set(op.ref, block.id);
      if (op.parent) {
        const parent = findBlock(doc, id(op.parent));
        if (!parent?.children) return { doc, problem: 'missingBlock' };
        if (kind.container) return { doc, problem: 'nested' };
        const column = op.column ?? 0;
        if (column < 0 || column >= parent.children.length)
          return { doc, problem: 'missingColumn' };
        return {
          doc: {
            ...doc,
            blocks: replaceBlock(doc.blocks, parent.id, (item) => ({
              ...item,
              children: item.children!.map((items, index) =>
                index === column
                  ? op.after
                    ? insertBlock(items, block, id(op.after))
                    : [...items, block]
                  : items,
              ),
            })),
          },
          added: [block.id],
        };
      }
      if (op.after) {
        if (!findBlock(doc, id(op.after))) return { doc, problem: 'missingBlock' };
        if (kind.container && holderOf(doc.blocks, id(op.after))) return { doc, problem: 'nested' };
        // Beside a top-level block it joins that block's area (unless one is named).
        const after = id(op.after);
        const anchor = doc.blocks.find((item) => item.id === after);
        return {
          doc: {
            ...doc,
            blocks: insertBlock(
              doc.blocks,
              anchor ? inZone(block, op.zone ?? zoneOf(anchor)) : block,
              after,
            ),
          },
          added: [block.id],
        };
      }
      // Without a place: the end of the named area (the body by default).
      return {
        doc: { ...doc, blocks: [...doc.blocks, inZone(block, op.zone ?? 'body')] },
        added: [block.id],
      };
    }
    case 'remove': {
      const ids = op.blocks.map(id);
      if (ids.some((item) => !findBlock(doc, item))) return { doc, problem: 'missingBlock' };
      return {
        doc: {
          ...doc,
          blocks: ids.reduce((blocks, item) => replaceBlock(blocks, item, () => null), doc.blocks),
        },
      };
    }
    case 'update': {
      const block = findBlock(doc, id(op.block));
      if (!block) return { doc, problem: 'missingBlock' };
      return {
        doc: {
          ...doc,
          blocks: replaceBlock(doc.blocks, block.id, (item) => ({
            ...item,
            values: { ...item.values, ...structuredClone(op.values) },
          })),
        },
      };
    }
    case 'move': {
      const block = findBlock(doc, id(op.block));
      if (!block) return { doc, problem: 'missingBlock' };
      if (op.after !== null && !findBlock(doc, id(op.after)))
        return { doc, problem: 'missingBlock' };
      if (block.children && op.after !== null && holderOf(doc.blocks, id(op.after)))
        return { doc, problem: 'nested' };
      const without = replaceBlock(doc.blocks, block.id, () => null);
      // It takes the area of the top-level block it follows (first = the area of the block that was first).
      const target = op.after === null ? null : id(op.after);
      const anchor =
        target === null ? doc.blocks[0] : doc.blocks.find((item) => item.id === target);
      const moved = anchor ? inZone(block, zoneOf(anchor)) : block;
      return {
        doc: {
          ...doc,
          blocks:
            op.after === null ? [moved, ...without] : insertBlock(without, moved, id(op.after)),
        },
      };
    }
    case 'zone': {
      const block = doc.blocks.find((item) => item.id === id(op.block));
      if (!block) return { doc, problem: 'missingBlock' };
      return { doc: { ...doc, blocks: moveToZone(doc.blocks, block.id, op.zone) } };
    }
    case 'duplicate': {
      const ids = op.blocks.map(id);
      const blocks = ids.map((item) => findBlock(doc, item));
      if (blocks.some((item) => !item)) return { doc, problem: 'missingBlock' };
      const copies = blocks.map((item) => cloneBlock(item!));
      if (count + allBlocks(copies).length > limit) return { doc, problem: 'tooMany' };
      let next = doc.blocks;
      copies.forEach((copy, index) => {
        next = insertBlock(next, copy, blocks[index]!.id);
      });
      return { doc: { ...doc, blocks: next }, added: copies.map((copy) => copy.id) };
    }
    case 'document': {
      const { op: _op, ...values } = op;
      return {
        doc: {
          ...doc,
          ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)),
        },
      };
    }
    case 'rebuild': {
      // The email's blocks made anew (one undo step brings the old ones back); subject, style and the rest stay.
      if (!op.blocks.length) return { doc, problem: 'empty' };
      const build = (spec: EmailBlockSpec, inside: boolean): EmailBlock | EmailProblem => {
        const kind = kinds(spec.type);
        if (!kind) return 'unknownType';
        if (kind.container && inside) return 'nested';
        const block = cloneBlock(newBlock(kind, spec.values));
        refs.set(spec.ref, block.id);
        if (kind.container) {
          const columns = kind.repeat
            ? [spec.columns?.[0] ?? []]
            : (spec.columns?.length ? spec.columns : [[], []]).slice(0, 3);
          const children: EmailBlock[][] = [];
          for (const column of columns) {
            const items: EmailBlock[] = [];
            for (const child of column) {
              const built = build(child, true);
              if (typeof built === 'string') return built;
              items.push(built);
            }
            children.push(items);
          }
          if (kind.repeat) return { ...block, children };
          while (children.length < 2) children.push([]);
          return {
            ...block,
            values: { ...block.values, columnCount: String(children.length) },
            children,
          };
        }
        return block;
      };
      const blocks: EmailBlock[] = [];
      for (const spec of op.blocks) {
        const built = build(spec, false);
        if (typeof built === 'string') return { doc, problem: built };
        blocks.push(inZone(built, spec.zone ?? 'body'));
      }
      if (allBlocks(blocks).length > limit) return { doc, problem: 'tooMany' };
      return { doc: { ...doc, blocks }, added: blocks.map((block) => block.id) };
    }
  }
}

/** Runs `ops` in order: each answer is its problem or null; steps that cannot be done change nothing. */
export function applyEmailOps(doc: EmailDocument, ops: readonly EmailOp[], kinds: EmailKinds) {
  const refs = new Map<string, string>();
  const results: (EmailProblem | null)[] = [];
  const added: string[] = [];
  let current = doc;
  for (const op of ops) {
    const result = applyOne(current, op, kinds, refs);
    results.push(result.problem ?? null);
    if (!result.problem) {
      current = { ...result.doc, blocks: normalizeZones(result.doc.blocks) };
      added.push(...(result.added ?? []));
    }
  }
  return { doc: current, results, refs: Object.fromEntries(refs), added };
}
