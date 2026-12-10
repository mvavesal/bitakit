import type { EmailBlock } from './index.js';
export function allBlocks(blocks: readonly EmailBlock[]): EmailBlock[] {
  return blocks.flatMap((block) => [block, ...(block.children ?? []).flatMap(allBlocks)]);
}
export function replaceBlock(
  blocks: EmailBlock[],
  id: string,
  update: (block: EmailBlock) => EmailBlock | null,
): EmailBlock[] {
  return blocks.flatMap((block) => {
    if (block.id === id) {
      const next = update(block);
      return next ? [next] : [];
    }
    return [
      {
        ...block,
        ...(block.children
          ? { children: block.children.map((column) => replaceBlock(column, id, update)) }
          : {}),
      },
    ];
  });
}
export function cloneBlock(block: EmailBlock): EmailBlock {
  return {
    ...structuredClone(block),
    id: crypto.randomUUID(),
    ...(block.children ? { children: block.children.map((column) => column.map(cloneBlock)) } : {}),
  };
}
export function insertBlock(blocks: EmailBlock[], block: EmailBlock, after: string): EmailBlock[] {
  if (blocks.some((item) => item.id === after)) {
    const next = [...blocks];
    next.splice(next.findIndex((item) => item.id === after) + 1, 0, block);
    return next;
  }
  if (allBlocks(blocks).some((item) => item.id === after))
    return blocks.map((item) => ({
      ...item,
      ...(item.children
        ? {
            children: item.children.map((column) =>
              allBlocks(column).some((child) => child.id === after)
                ? insertBlock(column, block, after)
                : column,
            ),
          }
        : {}),
    }));
  return [...blocks, block];
}

// 2026-11-11 (user: „areas for header, footer, and the body of the email“): a top-level block belongs to one of three areas.
// The mark is `zone` on the block ('header' | 'footer'; absent = body); the list always stays in the order header, body,
// footer, so everything that reads the blocks in order (rendering, the assistant's view) needs no change. Blocks inside
// columns never carry a mark.
export const emailZones = ['header', 'body', 'footer'] as const;
export type EmailZone = (typeof emailZones)[number];
export const zoneOf = (block: EmailBlock): EmailZone =>
  block.zone === 'header' || block.zone === 'footer' ? block.zone : 'body';
/** The block marked for an area (the body carries no mark). */
export function inZone(block: EmailBlock, zone: EmailZone): EmailBlock {
  const { zone: _old, ...rest } = block;
  return zone === 'body' ? rest : { ...rest, zone };
}
/** The top-level blocks by area, each in its order. */
export const zonesOf = (blocks: readonly EmailBlock[]): Record<EmailZone, EmailBlock[]> => ({
  header: blocks.filter((block) => zoneOf(block) === 'header'),
  body: blocks.filter((block) => zoneOf(block) === 'body'),
  footer: blocks.filter((block) => zoneOf(block) === 'footer'),
});
/** One list again – header, body, footer –, each block marked with the area it is in. */
export const joinZones = (zones: Record<EmailZone, EmailBlock[]>): EmailBlock[] =>
  emailZones.flatMap((zone) => zones[zone].map((block) => inZone(block, zone)));
/** Keeps the rule after any change: only top-level blocks carry an area, in the order header, body, footer (stable). */
export function normalizeZones(blocks: readonly EmailBlock[]): EmailBlock[] {
  const strip = (block: EmailBlock): EmailBlock => {
    const { zone: _zone, ...rest } = block;
    return block.children
      ? { ...rest, children: block.children.map((column) => column.map(strip)) }
      : rest;
  };
  const clean = blocks.map((block) =>
    inZone(
      block.children
        ? { ...block, children: block.children.map((column) => column.map(strip)) }
        : block,
      zoneOf(block),
    ),
  );
  return emailZones.flatMap((zone) => clean.filter((block) => zoneOf(block) === zone));
}
/** Moves a top-level block into another area: to the end of the header, the start of the footer, or where it stands in the body. */
export const moveToZone = (
  blocks: readonly EmailBlock[],
  id: string,
  zone: EmailZone,
): EmailBlock[] =>
  normalizeZones(blocks.map((block) => (block.id === id ? inZone(block, zone) : block)));
