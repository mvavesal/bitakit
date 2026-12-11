import type { JsonObject } from '@bitakit/property-inspector';
import type { EmailBlock, EmailDocument } from './index.js';

// Repeating content (2026-11-11, user: „how in email user can do loops … several products … 2-3 columns … or a table … list of
// users, list of products“): no scripting – a block with the role `repeat` holds ONE list of blocks, the item, and draws it
// once for every entry of a list the sender passes (`values.list` names it, e.g. `products`). Inside the item, `{{item}}` and
// `{{item.name}}` stand for the current entry. `expandRepeats` does that before rendering; without data the renderer shows
// the item a few times (`values.sample`) with its placeholders, so the designer's preview shows the flow.

export const repeatLimits = { items: 100, sample: 12 } as const;
/** How many sample items the designer shows (1–12, default 3). */
export const repeatSample = (block: EmailBlock): number =>
  Math.min(repeatLimits.sample, Math.max(1, Math.round(Number(block.values.sample)) || 3));
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const itemPattern = /\{\{\s*item((?:\.[a-zA-Z_][\w]*)*)\s*\}\}/g;
/** A value of the item: `{{item}}` itself or a path into it; objects and missing values are empty text. Formatted text (`html`)
 *  gets the value escaped, like every other placeholder there. */
function fill(value: unknown, item: unknown, key = ''): unknown {
  if (typeof value === 'string')
    return value.replace(itemPattern, (_all, path: string) => {
      const found = path
        ? path
            .slice(1)
            .split('.')
            .reduce<unknown>(
              (at, part) =>
                at && typeof at === 'object' && !Array.isArray(at)
                  ? (at as Record<string, unknown>)[part]
                  : undefined,
              item,
            )
        : item;
      const text =
        found === undefined || found === null || typeof found === 'object' ? '' : String(found);
      return key === 'html' ? escape(text) : text;
    });
  if (Array.isArray(value)) return value.map((entry) => fill(entry, item));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, fill(entry, item, name)]),
    );
  return value;
}
/** The email with every repeat block drawn out for the sender's data: one copy of its item per entry of the named list (at
 *  most 100; no list or not a list = none, the block then shows its empty text or nothing). Marked `__expanded`, so the
 *  renderer takes the copies as they are. Pure. */
export function expandRepeats(doc: EmailDocument, data: Record<string, unknown>): EmailDocument {
  return {
    ...doc,
    blocks: doc.blocks.map((block) => {
      if (block.role !== 'repeat' || !block.children) return block;
      const list = data[String(block.values.list ?? '').trim()];
      const items = Array.isArray(list) ? list.slice(0, repeatLimits.items) : [];
      const template = block.children[0] ?? [];
      return {
        ...block,
        values: { ...block.values, __expanded: true },
        children: items.map((item, index) =>
          template.map((child) => ({
            ...child,
            id: `${child.id}:${index}`,
            values: fill(child.values, item) as JsonObject,
          })),
        ),
      };
    }),
  };
}
