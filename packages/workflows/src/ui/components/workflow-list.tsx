'use client';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { isOperationError } from '@bitakit/core';
import { useBitaKitNavigation, useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  ChoiceList,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldLegend,
  Input,
  PageHeader,
  SidePanel,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@bitakit/ui/components';
import AddIcon from 'reicon-react/icons/Add';
import Edit2Icon from 'reicon-react/icons/Edit2';
import HierarchyIcon from 'reicon-react/icons/Hierarchy';
import type { WorkflowCatalog, WorkflowSummary } from '../../index.js';
import type { WorkflowsManage } from '../../services/manage.js';
import { reason, RunState, WorkflowState, when } from './status.js';

/** Where one workflow opens. */
export const workflowPath = (id: string) => `/workflows/${encodeURIComponent(id)}`;

type List =
  | { status: 'loading' }
  | { status: 'error'; error: string; forbidden: boolean }
  | { status: 'ready'; items: WorkflowSummary[] };

/** The organization's workflows; the replaceable part `workflows.list` renders it by default. */
export function WorkflowList() {
  const t = useTranslation();
  const manage = useService('workflows.manage') as WorkflowsManage | undefined;
  const { Link, navigate } = useBitaKitNavigation();
  const [list, setList] = useState<List>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The panel stays mounted while it closes; a new key each time it opens gives a fresh form.
  const [panel, setPanel] = useState<{ open: boolean; at: number } | null>(null);
  useEffect(() => {
    if (!manage) return;
    let current = true;
    setList({ status: 'loading' });
    manage
      .list()
      .then((items) => current && setList({ status: 'ready', items }))
      .catch(
        (error: unknown) =>
          current &&
          setList({
            status: 'error',
            error: reason(error, ''),
            forbidden: isOperationError(error) && error.code === 'FORBIDDEN',
          }),
      );
    return () => {
      current = false;
    };
  }, [manage, attempt]);
  const open = useCallback(
    (href: string) => (navigate ? navigate(href) : window.location.assign(href)),
    [navigate],
  );
  const Anchor = Link ?? 'a';
  const forbidden = list.status === 'error' && list.forbidden;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        icon={<HierarchyIcon aria-hidden="true" />}
        title={t('workflows.title', undefined, 'Workflows')}
        subtitle={t(
          'workflows.subtitle',
          undefined,
          'Steps that run by themselves when something happens, on a schedule or when you start them.',
        )}
        trailing={
          <Button
            disabled={!manage || forbidden}
            onClick={() => setPanel({ open: true, at: Date.now() })}
          >
            <AddIcon aria-hidden="true" data-icon="inline-start" />
            {t('workflows.new', undefined, 'New workflow')}
          </Button>
        }
      />
      {list.status === 'error' &&
        (list.forbidden ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HierarchyIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t('workflows.title', undefined, 'Workflows')}</EmptyTitle>
              <EmptyDescription>
                {t(
                  'workflows.forbidden',
                  undefined,
                  "Only the people who manage the organization's workflows see them.",
                )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <AlertMessage
            tone="error"
            title={t('workflows.loadFailed', undefined, 'The workflows could not be loaded.')}
            action={
              <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                {t('workflows.tryAgain', undefined, 'Try again')}
              </Button>
            }
          >
            {list.error}
          </AlertMessage>
        ))}
      {list.status === 'loading' && (
        <div
          aria-busy="true"
          aria-label={t('workflows.loading', undefined, 'Loading workflows')}
          className="flex flex-col gap-2"
        >
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {list.status === 'ready' && !list.items.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HierarchyIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t('workflows.none', undefined, 'No workflows yet')}</EmptyTitle>
            <EmptyDescription>
              {t(
                'workflows.noneText',
                undefined,
                'A workflow starts with one event, a schedule or by hand, then runs its steps in order.',
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {list.status === 'ready' && list.items.length > 0 && (
        <div className="min-w-0" data-slot="workflows-table">
          <Table framed className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>{t('workflows.name', undefined, 'Name')}</TableHead>
                <TableHead>{t('workflows.startsWith', undefined, 'Starts')}</TableHead>
                <TableHead className="w-48">{t('workflows.status', undefined, 'Status')}</TableHead>
                <TableHead>{t('workflows.lastRun', undefined, 'Last run')}</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">{t('workflows.actions', undefined, 'Actions')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((workflow) => (
                <TableRow key={workflow.id} data-workflow={workflow.id}>
                  <TableCell className="whitespace-normal">
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="w-full truncate">{workflow.name}</div>
                      {workflow.description && (
                        <div className="w-full truncate text-muted-foreground">
                          {workflow.description}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="w-full truncate text-muted-foreground">
                      {workflow.trigger ?? '–'}
                    </div>
                  </TableCell>
                  <TableCell>
                    <WorkflowState workflow={workflow} />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {workflow.lastRun ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <RunState status={workflow.lastRun.status} />
                        <span className="truncate text-muted-foreground">
                          {when(workflow.lastRun.at)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">
                        {t('workflows.noRun', undefined, 'Not yet')}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    <Button variant="ghost" size="sm" asChild>
                      <Anchor
                        href={workflowPath(workflow.id)}
                        aria-label={t(
                          'workflows.openNamed',
                          { name: workflow.name },
                          `Open ${workflow.name}`,
                        )}
                      >
                        <Edit2Icon aria-hidden="true" data-icon="inline-start" />
                        {t('workflows.open', undefined, 'Open')}
                      </Anchor>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {panel && manage && (
        <NewWorkflow
          key={panel.at}
          open={panel.open}
          manage={manage}
          onClose={() => setPanel((current) => current && { ...current, open: false })}
          onCreated={(id) => open(workflowPath(id))}
        />
      )}
    </div>
  );
}

/** A name and what starts it; the new workflow opens with only its start. */
function NewWorkflow({
  open,
  manage,
  onClose,
  onCreated,
}: {
  open: boolean;
  manage: WorkflowsManage;
  onClose(): void;
  onCreated(id: string): void;
}) {
  const t = useTranslation();
  const id = useId();
  const [catalog, setCatalog] = useState<WorkflowCatalog | null>(null);
  const [failure, setFailure] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    manage
      .catalog()
      .then((found) => {
        if (!current) return;
        setCatalog(found);
        setTrigger((chosen) => chosen || found.triggers[0]?.id || '');
      })
      .catch(
        (error: unknown) =>
          current && setFailure(reason(error, 'The choices could not be loaded.')),
      );
    return () => {
      current = false;
    };
  }, [manage]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !trigger || busy) return;
    setBusy(true);
    setFailure('');
    try {
      const created = await manage.create({
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        trigger,
      });
      onCreated(created.id);
    } catch (error) {
      setFailure(reason(error, t('workflows.failed', undefined, 'That did not work. Try again.')));
      setBusy(false);
    }
  };
  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onClose();
      }}
      lockOutside={busy}
      title={t('workflows.new', undefined, 'New workflow')}
      description={t(
        'workflows.newText',
        undefined,
        'It starts as a draft: nothing runs before you publish it.',
      )}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t('workflows.cancel', undefined, 'Cancel')}
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={!name.trim() || !trigger || busy}>
            <AddIcon aria-hidden="true" data-icon="inline-start" />
            {busy
              ? t('workflows.creating', undefined, 'Creating…')
              : t('workflows.create', undefined, 'Create workflow')}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={submit}
        noValidate
        aria-busy={busy || undefined}
        className="flex min-w-0 flex-col gap-6"
      >
        {failure && (
          <AlertMessage tone="error" onDismiss={() => setFailure('')}>
            {failure}
          </AlertMessage>
        )}
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{t('workflows.name', undefined, 'Name')}</FieldLabel>
            <Input
              id={`${id}-name`}
              autoFocus
              required
              maxLength={180}
              value={name}
              placeholder={t('workflows.namePlaceholder', undefined, 'Thank paying customers')}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-description`}>
              {t('workflows.descriptionOptional', undefined, 'Description (optional)')}
            </FieldLabel>
            <Textarea
              id={`${id}-description`}
              maxLength={1000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <FieldSet>
            <FieldLegend variant="label">
              {t('workflows.starts', undefined, 'What starts it')}
            </FieldLegend>
            {catalog ? (
              <ChoiceList
                label={t('workflows.starts', undefined, 'What starts it')}
                value={trigger}
                onChange={setTrigger}
                disabled={busy}
                options={catalog.triggers.map((entry) => ({
                  value: entry.id,
                  label: entry.label,
                  ...(entry.description ? { description: entry.description } : {}),
                }))}
              />
            ) : (
              !failure && (
                <div aria-busy="true" className="flex flex-col gap-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              )
            )}
          </FieldSet>
        </FieldGroup>
      </form>
    </SidePanel>
  );
}
