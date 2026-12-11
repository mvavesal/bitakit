'use client';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  DescribedFields,
  DetailsItem,
  DetailsList,
  DetailsSection,
  FieldDescription,
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  SidePanel,
} from '@bitakit/ui/components';
import FloppyIcon from 'reicon-react/icons/Floppy';
import RoutingIcon from 'reicon-react/icons/Routing';
import Routing2Icon from 'reicon-react/icons/Routing2';
import Trash4Icon from 'reicon-react/icons/Trash4';
import {
  builtIn,
  type WorkflowBlock,
  type WorkflowCatalog,
  type WorkflowCatalogEntry,
  type WorkflowGraph,
} from '../../index.js';
import { blockValues, formValues } from '../../path.js';
import { entryOf } from './workflow-path.js';

/** The steps the app offers; the chosen one is put on the path. */
export function StepPicker({
  open,
  catalog,
  place,
  continues,
  onChoose,
  onClose,
}: {
  open: boolean;
  catalog: WorkflowCatalog;
  /** Where it goes, in words: after which step, on which way. */
  place: string;
  /** Something follows where it goes: a step without a way on cannot go there. */
  continues: boolean;
  onChoose(entry: WorkflowCatalogEntry): void;
  onClose(): void;
}) {
  const t = useTranslation();
  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose();
      }}
      title={t('workflows.addStep', undefined, 'Add step')}
      description={place}
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          {t('workflows.cancel', undefined, 'Cancel')}
        </Button>
      }
    >
      <ItemGroup className="gap-2" data-slot="workflow-step-choices">
        {catalog.steps.map((entry) => {
          const blocked = continues && !entry.ways.length;
          return (
            <Item key={entry.id} asChild variant="outline">
              <button
                type="button"
                disabled={blocked}
                data-step={entry.id}
                onClick={() => onChoose(entry)}
              >
                <ItemMedia variant="icon">
                  {entry.ways.length > 1 ? (
                    <RoutingIcon aria-hidden="true" />
                  ) : (
                    <Routing2Icon aria-hidden="true" />
                  )}
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full">
                    <span className="truncate">{entry.label}</span>
                  </ItemTitle>
                  {(blocked || entry.description) && (
                    <ItemDescription>
                      {blocked
                        ? t('workflows.endsPath', undefined, 'It ends a path: add it at the end.')
                        : entry.description}
                    </ItemDescription>
                  )}
                </ItemContent>
              </button>
            </Item>
          );
        })}
      </ItemGroup>
    </SidePanel>
  );
}

/** The blocks before `id` on its path, nearest first, and what starts it. */
function before(graph: WorkflowGraph, catalog: WorkflowCatalog, id: string) {
  const earlier: WorkflowBlock[] = [];
  let start: WorkflowBlock | undefined;
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length) {
    const current = queue.shift()!;
    for (const link of graph.links) {
      if (link.target !== current || seen.has(link.source)) continue;
      seen.add(link.source);
      const block = graph.blocks.find((item) => item.id === link.source);
      if (!block) continue;
      if (entryOf(catalog, graph, block).trigger) start ??= block;
      else earlier.push(block);
      queue.push(block.id);
    }
  }
  return { earlier, start };
}

/** A block's settings: its fields, values from the run as `{{…}}`, removing a step. */
export function StepSettings({
  open,
  block,
  graph,
  catalog,
  problems,
  busy,
  onSave,
  onRemove,
  onClose,
}: {
  open: boolean;
  block: WorkflowBlock;
  graph: WorkflowGraph;
  catalog: WorkflowCatalog;
  problems: readonly string[];
  busy: boolean;
  onSave(values: WorkflowBlock['values']): Promise<boolean>;
  onRemove(): void;
  onClose(): void;
}) {
  const t = useTranslation();
  const id = useId();
  const found = entryOf(catalog, graph, block);
  const entry = found.entry!;
  const [values, setValues] = useState<Record<string, unknown>>(() => formValues(block.values));
  const fields = entry.fields.filter((field) => field.kind !== 'other');
  const { earlier, start } = found.trigger
    ? { earlier: [], start: undefined }
    : before(graph, catalog, block.id);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (await onSave(blockValues(entry.fields, values, block.values))) onClose();
  };
  const sources: { reference: string; meaning: string }[] = [];
  if (start?.definition === builtIn.manual)
    sources.push({
      reference: '{{startedBy.name}}',
      meaning: t('workflows.refPerson', undefined, 'Who started it'),
    });
  else if (start?.definition === builtIn.schedule)
    sources.push({
      reference: '{{slot}}',
      meaning: t('workflows.refSlot', undefined, 'When it was due'),
    });
  else if (start?.definition.startsWith('integrations.'))
    sources.push(
      {
        reference: '{{data.…}}',
        meaning: t(
          'workflows.refEvent',
          undefined,
          'A field of the event, for example {{data.amount}}',
        ),
      },
      { reference: '{{type}}', meaning: t('workflows.refType', undefined, 'Which event it was') },
    );
  else if (start)
    sources.push({
      reference: '{{…}}',
      meaning: t('workflows.refData', undefined, 'A field of the data that started it'),
    });
  for (const item of earlier) {
    const label = entryOf(catalog, graph, item).entry?.label ?? item.id;
    sources.push({
      reference: `{{steps.${item.id}.…}}`,
      meaning: t('workflows.refStep', { name: label }, `A field of the result of “${label}”`),
    });
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onClose();
      }}
      lockOutside={busy}
      title={entry.label}
      description={entry.description ?? undefined}
      footer={
        <>
          {!found.trigger && (
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              disabled={busy}
              onClick={onRemove}
            >
              <Trash4Icon aria-hidden="true" data-icon="inline-start" />
              {t('workflows.removeStep', undefined, 'Remove step')}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t('workflows.cancel', undefined, 'Cancel')}
          </Button>
          {fields.length > 0 && (
            <Button type="submit" form={`${id}-form`} disabled={busy}>
              <FloppyIcon aria-hidden="true" data-icon="inline-start" />
              {busy
                ? t('workflows.saving', undefined, 'Saving…')
                : t('workflows.save', undefined, 'Save')}
            </Button>
          )}
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={save}
        noValidate
        aria-busy={busy || undefined}
        className="flex min-w-0 flex-col gap-6"
      >
        {problems.length > 0 && (
          <AlertMessage tone="error" title={t('workflows.fixThis', undefined, 'Before publishing')}>
            {problems.join(' ')}
          </AlertMessage>
        )}
        {fields.length ? (
          <DescribedFields
            idPrefix={id}
            fields={fields}
            values={values}
            textNumbers={!found.trigger}
            disabled={busy}
            onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
          />
        ) : (
          <FieldDescription>
            {t('workflows.noSettings', undefined, 'This step has nothing to set.')}
          </FieldDescription>
        )}
        {sources.length > 0 && fields.length > 0 && (
          <DetailsSection
            title={t('workflows.references', undefined, 'Values from the run')}
            collapsible
          >
            <FieldDescription>
              {t(
                'workflows.referencesText',
                undefined,
                'Write one of these into a field; the run fills it in. A run’s details show every field of a result.',
              )}
            </FieldDescription>
            <DetailsList>
              {sources.map((source) => (
                <DetailsItem key={source.reference} label={source.reference}>
                  {source.meaning}
                </DetailsItem>
              ))}
            </DetailsList>
          </DetailsSection>
        )}
      </form>
    </SidePanel>
  );
}
