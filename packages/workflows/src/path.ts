import type { DescribedField } from '@bitakit/core';
import {
  bindingFromText,
  textFromBinding,
  type ValueBinding,
  type WorkflowBlock,
  type WorkflowGraph,
  type WorkflowLink,
} from './graph.js';

// How the screens change a workflow's steps: a path from what starts it, where a step with several
// ways out (a condition) splits into lanes. Each change answers a new graph in the stored format.

/** The way a link leaves its block by; "next" when it names none. */
export const wayOf = (link: WorkflowLink) => link.sourceHandle ?? 'next';

/** The link that leaves `block` by `way`. */
export function linkOut(graph: WorkflowGraph, block: string, way: string) {
  return graph.links.find((link) => link.source === block && wayOf(link) === way);
}

const link = (source: string, target: string, way: string): WorkflowLink => ({
  id: `${source}-${way}-${target}`,
  source,
  target,
  ...(way === 'next' ? {} : { sourceHandle: way }),
});

/**
 * A new block's id from its step's name (`integrations.acme.payment-link` → `payment-link`, then
 * `payment-link-2`). References name it (`{{steps.payment-link.url}}`), so it stays readable.
 */
export function newBlockId(graph: WorkflowGraph, definition: string): string {
  const base =
    (definition.split('.').pop() ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'step';
  const taken = new Set(graph.blocks.map((block) => block.id));
  if (!taken.has(base)) return base;
  for (let count = 2; ; count++) if (!taken.has(`${base}-${count}`)) return `${base}-${count}`;
}

/**
 * Puts a step after `after.block` on its way `after.way`. What followed there continues on the
 * new step's first way; a step without a way out only ends a path.
 */
export function insertStep(
  graph: WorkflowGraph,
  after: { block: string; way: string },
  step: { definition: string; ways: readonly string[]; values?: WorkflowBlock['values'] },
): { graph: WorkflowGraph; id: string } {
  const source = graph.blocks.find((block) => block.id === after.block);
  if (!source) throw new Error('The step it should follow is missing.');
  const id = newBlockId(graph, step.definition);
  const before = linkOut(graph, after.block, after.way);
  const first = step.ways[0];
  if (before && !first) throw new Error('This step ends a path: add it at the end.');
  const links = graph.links.filter((item) => item !== before);
  links.push(link(after.block, id, after.way));
  if (before && first) links.push(link(id, before.target, first));
  const block: WorkflowBlock = {
    id,
    definition: step.definition,
    values: step.values ?? {},
    position: { x: source.position.x, y: source.position.y + 160 },
  };
  return { id, graph: { ...graph, blocks: [...graph.blocks, block], links } };
}

/**
 * Takes a step out. With one way on, what followed moves up to its place; a step with lanes (a
 * condition: `lanes`, or more than one way in use) takes the steps only its lanes reach with it.
 * Answers the ids it took out.
 */
export function removeStep(
  graph: WorkflowGraph,
  id: string,
  { lanes }: { lanes?: boolean } = {},
): { graph: WorkflowGraph; removed: string[] } {
  const outgoing = graph.links.filter((item) => item.source === id);
  const incoming = graph.links.filter((item) => item.target === id);
  const kept = graph.links.filter((item) => item.source !== id && item.target !== id);
  if (!(lanes ?? outgoing.length > 1)) {
    const next = outgoing[0]?.target;
    const links = next
      ? [...kept, ...incoming.map((item) => link(item.source, next, wayOf(item)))]
      : kept;
    return {
      graph: { ...graph, blocks: graph.blocks.filter((block) => block.id !== id), links },
      removed: [id],
    };
  }
  // What the step leads to, and what stays reachable without it.
  const below = new Set<string>();
  const walk = (from: string) => {
    for (const item of graph.links)
      if (item.source === from && !below.has(item.target)) {
        below.add(item.target);
        walk(item.target);
      }
  };
  walk(id);
  const reached = new Set<string>();
  const reach = (from: string) => {
    if (reached.has(from)) return;
    reached.add(from);
    for (const item of kept) if (item.source === from) reach(item.target);
  };
  for (const block of graph.blocks)
    if (block.id !== id && !below.has(block.id) && !kept.some((item) => item.target === block.id))
      reach(block.id);
  const removed = new Set([id, ...[...below].filter((block) => !reached.has(block))]);
  return {
    graph: {
      ...graph,
      blocks: graph.blocks.filter((block) => !removed.has(block.id)),
      links: kept.filter((item) => !removed.has(item.source) && !removed.has(item.target)),
    },
    removed: [...removed],
  };
}

/** A block's values replaced. */
export function withValues(
  graph: WorkflowGraph,
  id: string,
  values: WorkflowBlock['values'],
): WorkflowGraph {
  return {
    ...graph,
    blocks: graph.blocks.map((block) => (block.id === id ? { ...block, values } : block)),
  };
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** A block's values as its form shows them: a value taken from the run as `{{…}}` text. */
export function formValues(values: WorkflowBlock['values']): Record<string, unknown> {
  const { inputBindings, ...rest } = values;
  const shown: Record<string, unknown> = { ...rest };
  for (const [key, binding] of Object.entries(record(inputBindings)))
    shown[key] = textFromBinding(binding as ValueBinding);
  return shown;
}

/**
 * The form's values back as a block's values. A text with `{{…}}` becomes a binding, a number
 * field's text a number, an empty text no value; values the form does not show stay.
 */
export function blockValues(
  fields: readonly DescribedField[],
  form: Readonly<Record<string, unknown>>,
  previous: WorkflowBlock['values'] = {},
): WorkflowBlock['values'] {
  const shown = new Set(fields.filter((field) => field.kind !== 'other').map((field) => field.key));
  const { inputBindings, ...rest } = previous;
  const values: Record<string, unknown> = Object.fromEntries(
    Object.entries(rest).filter(([key]) => !shown.has(key)),
  );
  const bindings: Record<string, unknown> = Object.fromEntries(
    Object.entries(record(inputBindings)).filter(([key]) => !shown.has(key)),
  );
  for (const field of fields) {
    if (!shown.has(field.key)) continue;
    const value = form[field.key];
    if (typeof value !== 'string') {
      if (value !== undefined && value !== null) values[field.key] = value;
      continue;
    }
    const binding = bindingFromText(value);
    if (binding) bindings[field.key] = binding;
    else if (value.trim() === '') continue;
    else if (field.kind === 'number' && Number.isFinite(Number(value)))
      values[field.key] = Number(value);
    else values[field.key] = value;
  }
  return (
    Object.keys(bindings).length ? { ...values, inputBindings: bindings } : values
  ) as WorkflowBlock['values'];
}
