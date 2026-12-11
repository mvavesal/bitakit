import { z } from 'zod';

// A workflow's graph, as it is stored: blocks (a trigger or a step each, `definition` names it),
// the links between them by way out (`sourceHandle`, "next" when absent) and groups. The same
// format as KnightCMS's visual workflows, so their stored workflows can run here without a data
// move. A block's `values` are its settings; `values.inputBindings` fills settings from the data
// that started the run and from earlier results when the step runs.

const identifier = z.string().min(1).max(120);
const coordinate = z.number().finite().min(-100000).max(100000);

/** A piece of a composed value: plain text, or a reference into the run's data. */
export const valuePart = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string().max(10000) }),
  z.strictObject({
    kind: z.literal('reference'),
    path: z.array(z.string().min(1).max(120)).min(1).max(12),
  }),
]);
export const bindingFormats = ['none', 'trim', 'uppercase', 'lowercase', 'date'] as const;
/** A setting's value: as written (`value`), or composed of text and references (`compose`). */
export const valueBinding = z.strictObject({
  mode: z.enum(['value', 'compose']),
  value: z.string().max(10000).default(''),
  format: z.enum(bindingFormats).optional(),
  parts: z.array(valuePart).max(100).default([]),
});
export type ValuePart = z.infer<typeof valuePart>;
export type ValueBinding = z.infer<typeof valueBinding>;
const bindings = z.record(z.string().min(1).max(200), valueBinding);

export const workflowBlock = z.strictObject({
  id: identifier,
  definition: identifier,
  values: z.record(z.string().max(120), z.json()),
  position: z.strictObject({ x: coordinate, y: coordinate }),
});
export const workflowLink = z.strictObject({
  id: identifier,
  source: identifier,
  target: identifier,
  sourceHandle: z.string().max(100).nullable().optional(),
});
export const workflowGraph = z
  .strictObject({
    kind: z.enum(['workflow', 'component']).optional(),
    inputs: z
      .array(
        z
          .string()
          .regex(/^[A-Za-z][A-Za-z0-9_]*$/)
          .max(120),
      )
      .max(30)
      .optional(),
    executionMode: z.enum(['test', 'live']).optional(),
    blocks: z.array(workflowBlock).max(100),
    links: z.array(workflowLink).max(200),
    groups: z
      .array(
        z.strictObject({
          id: identifier,
          members: z.array(identifier).max(100),
          collapsed: z.boolean(),
        }),
      )
      .max(50)
      .default([]),
  })
  .superRefine((graph, context) => {
    const issue = (message: string) => context.addIssue({ code: 'custom', message });
    const ids = new Set(graph.blocks.map((block) => block.id));
    if (ids.size !== graph.blocks.length) issue('Two blocks have the same id.');
    if (new Set(graph.links.map((link) => link.id)).size !== graph.links.length)
      issue('Two links have the same id.');
    const ways = new Set<string>();
    for (const link of graph.links) {
      if (!ids.has(link.source) || !ids.has(link.target)) issue('A link leads to a missing block.');
      const way = `${link.source}:${link.sourceHandle ?? 'next'}`;
      if (ways.has(way)) issue('A way out leads to one block only.');
      ways.add(way);
    }
    // No circles: a run walks forward only.
    const visiting = new Set<string>();
    const done = new Set<string>();
    const visit = (id: string): boolean => {
      if (visiting.has(id)) return false;
      if (done.has(id)) return true;
      visiting.add(id);
      for (const link of graph.links) if (link.source === id && !visit(link.target)) return false;
      visiting.delete(id);
      done.add(id);
      return true;
    };
    if (graph.blocks.some((block) => !visit(block.id))) issue('Links may not run in a circle.');
    for (const block of graph.blocks)
      if (
        block.values.inputBindings !== undefined &&
        !bindings.safeParse(block.values.inputBindings).success
      )
        issue('A value taken from earlier steps is not readable.');
    if (graph.groups.some((group) => group.members.some((member) => !ids.has(member))))
      issue('A group names a missing block.');
  });
export type WorkflowBlock = z.infer<typeof workflowBlock>;
export type WorkflowLink = z.infer<typeof workflowLink>;
export type WorkflowGraph = z.infer<typeof workflowGraph>;

/** The data a run reads references from: the trigger's data at the top, earlier results in `steps`. */
export type RunSources = Record<string, unknown> & { steps: Record<string, unknown> };

const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
/** The value one binding gives, read from `sources`; a missing reference throws, never guesses. */
export function resolveBinding(binding: ValueBinding, sources: Record<string, unknown>): unknown {
  const format = (value: unknown) => {
    switch (binding.format) {
      case 'trim':
        return String(value).trim();
      case 'uppercase':
        return String(value).toUpperCase();
      case 'lowercase':
        return String(value).toLowerCase();
      case 'date': {
        if (
          typeof value !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}/.test(value) ||
          !Number.isFinite(Date.parse(value))
        )
          throw new Error('A date like 2026-12-11 is needed.');
        return new Date(value).toISOString().slice(0, 10);
      }
      default:
        return value;
    }
  };
  if (binding.mode === 'value') return format(binding.value);
  const parts = binding.parts.map((part) => {
    if (part.kind === 'text') return part.text;
    let value: unknown = sources;
    for (const key of part.path) {
      if (forbidden.has(key) || !value || typeof value !== 'object' || !Object.hasOwn(value, key))
        throw new Error(`There is no value at ${part.path.join('.')}.`);
      value = (value as Record<string, unknown>)[key];
    }
    if (value === undefined) throw new Error(`There is no value at ${part.path.join('.')}.`);
    return value;
  });
  // One reference alone keeps its kind (a number stays a number); several become one text.
  return format(
    parts.length === 1
      ? parts[0]
      : parts
          .map((value) => (typeof value === 'object' ? JSON.stringify(value) : String(value)))
          .join(''),
  );
}
/** A block's settings with its bindings filled in from `sources`. */
export function settingsOf(
  values: Readonly<Record<string, unknown>>,
  sources: Record<string, unknown>,
): Record<string, unknown> {
  const { inputBindings, ...rest } = values;
  const settings: Record<string, unknown> = { ...rest };
  const parsed = bindings.parse(inputBindings ?? {});
  for (const [key, binding] of Object.entries(parsed))
    settings[key] = resolveBinding(binding, sources);
  return settings;
}

const reference = /\{\{\s*([^{}]+?)\s*\}\}/g;
/**
 * A written text with references (`Paid: {{data.amount}}`) as a binding; none when it holds no
 * reference. The screens write references this way; the engine keeps them as bindings.
 */
export function bindingFromText(text: string): ValueBinding | null {
  const parts: ValuePart[] = [];
  let last = 0;
  for (const match of text.matchAll(reference)) {
    const path = match[1]!.split('.').map((key) => key.trim());
    if (path.some((key) => !key)) continue;
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) });
    parts.push({ kind: 'reference', path });
    last = match.index + match[0].length;
  }
  if (!parts.some((part) => part.kind === 'reference')) return null;
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return { mode: 'compose', value: '', parts };
}
/** A binding written back as text with `{{…}}` references, for a field to show. */
export function textFromBinding(binding: ValueBinding): string {
  if (binding.mode === 'value') return binding.value;
  return binding.parts
    .map((part) => (part.kind === 'text' ? part.text : `{{${part.path.join('.')}}}`))
    .join('');
}
