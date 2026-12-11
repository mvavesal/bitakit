'use client';
import type { ReactNode } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  Badge,
  Button,
  DetailsSection,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldDescription,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  StatusChip,
} from '@bitakit/ui/components';
import AddIcon from 'reicon-react/icons/Add';
import Edit2Icon from 'reicon-react/icons/Edit2';
import FlashIcon from 'reicon-react/icons/Flash';
import MoreIcon from 'reicon-react/icons/More';
import RoutingIcon from 'reicon-react/icons/Routing';
import Routing2Icon from 'reicon-react/icons/Routing2';
import Trash4Icon from 'reicon-react/icons/Trash4';
import type {
  WorkflowBlock,
  WorkflowCatalog,
  WorkflowCatalogEntry,
  WorkflowGraph,
} from '../../index.js';
import { formValues, linkOut, wayOf } from '../../path.js';

// The steps of a workflow as a path: what starts it, then each step in order. A step with several
// ways out (a condition) splits into lanes side by side; every path ends with "Add step".

export type Way = { id: string; label: string };
export type PathEntry = { entry: WorkflowCatalogEntry | undefined; trigger: boolean; ways: Way[] };

/** What the catalog says about a block; a block the app no longer offers keeps the ways it has. */
export function entryOf(
  catalog: WorkflowCatalog,
  graph: WorkflowGraph,
  block: WorkflowBlock,
): PathEntry {
  const trigger = catalog.triggers.find((item) => item.id === block.definition);
  if (trigger) return { entry: trigger, trigger: true, ways: [{ id: 'next', label: 'Next' }] };
  const step = catalog.steps.find((item) => item.id === block.definition);
  if (step) return { entry: step, trigger: false, ways: step.ways };
  const ways = [...new Set(graph.links.filter((link) => link.source === block.id).map(wayOf))].map(
    (id) => ({ id, label: id }),
  );
  return {
    entry: undefined,
    trigger: false,
    ways: ways.length ? ways : [{ id: 'next', label: 'Next' }],
  };
}

/** A block's settings in a line: the values it has, as they are written. */
export function summaryOf(entry: WorkflowCatalogEntry | undefined, block: WorkflowBlock) {
  if (!entry) return '';
  const values = formValues(block.values);
  return entry.fields
    .filter(
      (field) =>
        field.kind !== 'other' && values[field.key] !== undefined && values[field.key] !== '',
    )
    .slice(0, 3)
    .map((field) => {
      const value = values[field.key];
      const shown =
        field.kind === 'choice'
          ? (field.choices?.find((choice) => choice.value === value)?.label ?? String(value))
          : typeof value === 'boolean'
            ? value
              ? '✓'
              : '–'
            : String(value);
      return `${field.label}: ${shown}`;
    })
    .join(' · ');
}

/** The blocks a run can reach from what starts it. */
export function reachable(graph: WorkflowGraph, starts: readonly string[]) {
  const reached = new Set<string>();
  const walk = (id: string) => {
    if (reached.has(id)) return;
    reached.add(id);
    for (const link of graph.links) if (link.source === id) walk(link.target);
  };
  for (const start of starts) walk(start);
  return reached;
}

export function WorkflowPath({
  graph,
  catalog,
  problems,
  busy,
  onEdit,
  onAdd,
  onRemove,
}: {
  graph: WorkflowGraph;
  catalog: WorkflowCatalog;
  /** Messages of the last publishing check, by block. */
  problems: Readonly<Record<string, string[]>>;
  busy: boolean;
  onEdit(block: string): void;
  onAdd(after: { block: string; way: string }): void;
  onRemove(block: string): void;
}) {
  const t = useTranslation();
  const blocks = new Map(graph.blocks.map((block) => [block.id, block]));
  const starts = graph.blocks.filter((block) => entryOf(catalog, graph, block).trigger);
  const reached = reachable(
    graph,
    starts.map((block) => block.id),
  );
  const loose = graph.blocks.filter((block) => !reached.has(block.id));
  // A block that two ways lead to shows once; the second way says where it continues.
  const shown = new Set<string>();

  const add = (after: { block: string; way: string }) => (
    <Button
      key={`add:${after.block}:${after.way}`}
      type="button"
      variant="outline"
      size="sm"
      className="self-start"
      disabled={busy}
      onClick={() => onAdd(after)}
    >
      <AddIcon aria-hidden="true" data-icon="inline-start" />
      {t('workflows.addStep', undefined, 'Add step')}
    </Button>
  );

  const card = (block: WorkflowBlock, found: PathEntry, connected = true) => {
    const label =
      found.entry?.label ??
      t('workflows.unknownStep', undefined, 'A step this app no longer offers');
    const summary = summaryOf(found.entry, block);
    const issues = problems[block.id] ?? [];
    const many = found.ways.length > 1;
    return (
      <Item
        key={`block:${block.id}`}
        variant="outline"
        data-block={block.id}
        data-definition={block.definition}
      >
        <ItemMedia variant="icon">
          {found.trigger ? (
            <FlashIcon aria-hidden="true" />
          ) : many ? (
            <RoutingIcon aria-hidden="true" />
          ) : (
            <Routing2Icon aria-hidden="true" />
          )}
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full">
            <span className="truncate">{label}</span>
          </ItemTitle>
          <ItemDescription className="truncate">
            {issues[0] ?? (summary || found.entry?.description || block.id)}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          {issues.length > 0 && (
            <StatusChip tone="error">
              {t('workflows.needsAttention', undefined, 'Needs attention')}
            </StatusChip>
          )}
          {found.entry && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={t('workflows.editNamed', { name: label }, `Edit ${label}`)}
              onClick={() => onEdit(block.id)}
            >
              <Edit2Icon aria-hidden="true" data-icon="inline-start" />
              {t('workflows.edit', undefined, 'Edit')}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                aria-label={t('workflows.moreNamed', { name: label }, `More for ${label}`)}
              >
                <MoreIcon aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {connected &&
                found.ways.map((way) => (
                  <DropdownMenuItem
                    key={way.id}
                    onSelect={() => onAdd({ block: block.id, way: way.id })}
                  >
                    <AddIcon aria-hidden="true" />
                    {many
                      ? t('workflows.addOnWay', { way: way.label }, `Add step on “${way.label}”`)
                      : t('workflows.addAfter', undefined, 'Add step after')}
                  </DropdownMenuItem>
                ))}
              {!found.trigger && (
                <>
                  {connected && <DropdownMenuSeparator />}
                  <DropdownMenuItem variant="destructive" onSelect={() => onRemove(block.id)}>
                    <Trash4Icon aria-hidden="true" />
                    {t('workflows.removeStep', undefined, 'Remove step')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </ItemActions>
      </Item>
    );
  };

  /** The blocks from `id` on: one after another, lanes where a step has several ways. */
  const from = (id: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let current = blocks.get(id);
    while (current) {
      if (shown.has(current.id)) {
        const label = entryOf(catalog, graph, current).entry?.label ?? current.id;
        nodes.push(
          <FieldDescription key={`again:${current.id}:${nodes.length}`}>
            {t('workflows.continuesAt', { name: label }, `Continues at “${label}”.`)}
          </FieldDescription>,
        );
        break;
      }
      shown.add(current.id);
      const found = entryOf(catalog, graph, current);
      nodes.push(card(current, found));
      if (found.ways.length > 1) {
        const source = current.id;
        nodes.push(
          <div
            key={`lanes:${source}`}
            className="grid min-w-0 gap-4 sm:grid-cols-2"
            data-slot="workflow-lanes"
          >
            {found.ways.map((way) => {
              const link = linkOut(graph, source, way.id);
              return (
                <div key={way.id} className="flex min-w-0 flex-col gap-2" data-way={way.id}>
                  <Badge variant="outline" className="self-start">
                    {way.label}
                  </Badge>
                  {link ? from(link.target) : add({ block: source, way: way.id })}
                </div>
              );
            })}
          </div>,
        );
        break;
      }
      const way = found.ways[0]?.id;
      if (!way) break;
      const link = linkOut(graph, current.id, way);
      if (!link) {
        nodes.push(add({ block: current.id, way }));
        break;
      }
      current = blocks.get(link.target);
    }
    return nodes;
  };

  return (
    <div className="flex min-w-0 flex-col gap-6" data-slot="workflow-path">
      <div className="flex min-w-0 flex-col gap-2">{starts.flatMap((start) => from(start.id))}</div>
      {loose.length > 0 && (
        <DetailsSection title={t('workflows.loose', undefined, 'Not connected')}>
          <FieldDescription>
            {t(
              'workflows.looseText',
              undefined,
              'Nothing leads to these steps, so they never run. Remove them before publishing.',
            )}
          </FieldDescription>
          <ItemGroup className="gap-2">
            {loose.map((block) => card(block, entryOf(catalog, graph, block), false))}
          </ItemGroup>
        </DetailsSection>
      )}
    </div>
  );
}
