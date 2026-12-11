'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  CodeBlock,
  DetailsItem,
  DetailsList,
  DetailsSection,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldDescription,
  SidePanel,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@bitakit/ui/components';
import EyeIcon from 'reicon-react/icons/Eye';
import RepeatIcon from 'reicon-react/icons/Repeat';
import StopCircleIcon from 'reicon-react/icons/StopCircle';
import TimerIcon from 'reicon-react/icons/Timer';
import type { WorkflowCatalog, WorkflowRunDetails, WorkflowRunView } from '../../index.js';
import type { WorkflowsManage } from '../../services/manage.js';
import { reason, RunState, when } from './status.js';

const unfinished = (status: WorkflowRunView['status']) =>
  status === 'queued' || status === 'running';
/** How long something took, in words: "0.4 s", "12 s", "3 min 5 s". */
const took = (start: string | null, end: string | null) => {
  if (!start || !end) return '';
  const ms = Math.max(0, Date.parse(end) - Date.parse(start));
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};
const json = (value: unknown) => JSON.stringify(value ?? null, null, 2);
/** How often an open list looks again: soon while a run is unfinished. */
const poll = (busy: boolean) => (busy ? 2_000 : 10_000);

/** The latest runs of a workflow; a row opens the run with each of its steps. */
export function WorkflowRuns({
  manage,
  workflowId,
  catalog,
  waiting,
  opened,
  onOpen,
}: {
  manage: WorkflowsManage;
  workflowId: string;
  catalog: WorkflowCatalog;
  /** What the empty list says: how this workflow starts. */
  waiting: string;
  /** The run whose panel is open. */
  opened: { id: string; at: number } | null;
  onOpen(run: { id: string; at: number } | null): void;
}) {
  const t = useTranslation();
  const [runs, setRuns] = useState<WorkflowRunView[] | null>(null);
  const [older, setOlder] = useState<WorkflowRunView[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [visible, setVisible] = useState(!!opened);
  useEffect(() => setVisible(!!opened), [opened]);

  const load = useCallback(async () => {
    try {
      setRuns(await manage.runs({ workflowId }));
      setFailure(null);
    } catch (error) {
      setFailure(reason(error, 'The runs could not be loaded.'));
    }
  }, [manage, workflowId]);
  const busy = !!runs?.some((run) => unfinished(run.status));
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, poll(busy));
    return () => window.clearInterval(timer);
  }, [load, busy]);

  const all = [
    ...(runs ?? []),
    ...older.filter((run) => !runs?.some((item) => item.id === run.id)),
  ];
  const more = async () => {
    const last = all.at(-1);
    if (!last) return;
    try {
      const found = await manage.runs({ workflowId, before: last.createdAt });
      setOlder((current) => [...current, ...found]);
    } catch (error) {
      setFailure(reason(error, 'The runs could not be loaded.'));
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="workflow-runs">
      {failure && (
        <AlertMessage
          tone="error"
          title={t('workflows.runsFailed', undefined, 'The runs could not be loaded.')}
          action={
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {t('workflows.tryAgain', undefined, 'Try again')}
            </Button>
          }
        >
          {failure}
        </AlertMessage>
      )}
      {!runs && !failure && (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {runs && !all.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TimerIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t('workflows.noRuns', undefined, 'No runs yet')}</EmptyTitle>
            <EmptyDescription>{waiting}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {all.length > 0 && (
        <div className="min-w-0">
          <Table framed className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-36">{t('workflows.status', undefined, 'Status')}</TableHead>
                <TableHead>{t('workflows.started', undefined, 'Started')}</TableHead>
                <TableHead>{t('workflows.startedBy', undefined, 'Started by')}</TableHead>
                <TableHead className="w-24">{t('workflows.took', undefined, 'Took')}</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">{t('workflows.actions', undefined, 'Actions')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {all.map((run) => (
                <TableRow key={run.id} data-run={run.id} data-status={run.status}>
                  <TableCell>
                    <RunState status={run.status} />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="w-full truncate">{when(run.startedAt ?? run.createdAt)}</div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="w-full truncate text-muted-foreground">
                      {run.mode === 'test'
                        ? t(
                            'workflows.triggerTest',
                            { trigger: run.trigger },
                            `${run.trigger} · test`,
                          )
                        : run.trigger}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {took(run.startedAt, run.finishedAt)}
                  </TableCell>
                  <TableCell className="text-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpen({ id: run.id, at: Date.now() })}
                    >
                      <EyeIcon aria-hidden="true" data-icon="inline-start" />
                      {t('workflows.view', undefined, 'View')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {all.length >= 30 && all.length % 30 === 0 && (
        <Button type="button" variant="outline" className="self-center" onClick={() => void more()}>
          {t('workflows.olderRuns', undefined, 'Show older runs')}
        </Button>
      )}
      {opened && (
        <RunPanel
          key={opened.at}
          id={opened.id}
          open={visible}
          manage={manage}
          catalog={catalog}
          onChanged={() => void load()}
          onReplayed={(id) => onOpen({ id, at: Date.now() })}
          onClose={() => {
            setVisible(false);
            onOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** One run: its facts, the data it started with, each step with its values and result. */
function RunPanel({
  id,
  open,
  manage,
  catalog,
  onChanged,
  onReplayed,
  onClose,
}: {
  id: string;
  open: boolean;
  manage: WorkflowsManage;
  catalog: WorkflowCatalog;
  onChanged(): void;
  /** A replay started: its run opens. */
  onReplayed(id: string): void;
  onClose(): void;
}) {
  const t = useTranslation();
  const [run, setRun] = useState<WorkflowRunDetails | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const load = useCallback(async () => {
    try {
      setRun(await manage.run({ id }));
      setFailure(null);
    } catch (error) {
      setFailure(reason(error, 'The run could not be loaded.'));
    }
  }, [manage, id]);
  useEffect(() => {
    void load();
  }, [load]);
  const going = !!run && unfinished(run.status);
  useEffect(() => {
    if (!going) return;
    const timer = window.setInterval(() => void load(), 1_500);
    return () => window.clearInterval(timer);
  }, [going, load]);
  const stop = async () => {
    setStopping(true);
    try {
      setRun(await manage.cancel({ id }));
      onChanged();
    } catch (error) {
      setFailure(reason(error, 'The run could not be stopped.'));
    } finally {
      setStopping(false);
    }
  };
  const replay = async () => {
    setStopping(true);
    try {
      const again = await manage.replay({ runId: id });
      onChanged();
      onReplayed(again.id);
    } catch (error) {
      setFailure(reason(error, 'The run could not be replayed.'));
    } finally {
      setStopping(false);
    }
  };
  const wayLabel = (definition: string, way: string | null) => {
    const ways = catalog.steps.find((entry) => entry.id === definition)?.ways ?? [];
    return ways.length > 1 && way ? (ways.find((item) => item.id === way)?.label ?? way) : null;
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose();
      }}
      title={t('workflows.run', undefined, 'Run')}
      description={run ? when(run.startedAt ?? run.createdAt) : undefined}
      footer={
        <>
          {going && (
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              disabled={stopping}
              onClick={() => void stop()}
            >
              <StopCircleIcon aria-hidden="true" data-icon="inline-start" />
              {t('workflows.stopRun', undefined, 'Stop run')}
            </Button>
          )}
          {run && !going && !run.parentId && (
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              disabled={stopping}
              onClick={() => void replay()}
            >
              <RepeatIcon aria-hidden="true" data-icon="inline-start" />
              {t('workflows.replay', undefined, 'Replay as a test')}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            {t('workflows.close', undefined, 'Close')}
          </Button>
        </>
      }
    >
      <div
        className="flex min-w-0 flex-col gap-6"
        data-slot="workflow-run"
        aria-busy={!run || undefined}
      >
        {failure && <AlertMessage tone="error">{failure}</AlertMessage>}
        {!run && !failure && (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {run && (
          <>
            <DetailsSection>
              <DetailsList>
                <DetailsItem label={t('workflows.status', undefined, 'Status')}>
                  <RunState status={run.status} />
                </DetailsItem>
                <DetailsItem label={t('workflows.startedBy', undefined, 'Started by')}>
                  {run.trigger}
                </DetailsItem>
                {run.mode === 'test' && (
                  <DetailsItem label={t('workflows.mode', undefined, 'Kind')}>
                    {t(
                      'workflows.testRun',
                      undefined,
                      'Test: steps showed what they would do, nothing left the app',
                    )}
                  </DetailsItem>
                )}
                {run.finishedAt && (
                  <DetailsItem label={t('workflows.took', undefined, 'Took')}>
                    {took(run.startedAt ?? run.createdAt, run.finishedAt)}
                  </DetailsItem>
                )}
                <DetailsItem label={t('workflows.version', undefined, 'Version')}>
                  {run.revision}
                </DetailsItem>
              </DetailsList>
            </DetailsSection>
            {run.error && (
              <AlertMessage
                tone="error"
                title={t('workflows.runFailed', undefined, 'The run stopped')}
              >
                {run.error}
              </AlertMessage>
            )}
            <DetailsSection
              title={t('workflows.startData', undefined, 'Data it started with')}
              collapsible
            >
              <CodeBlock language="json" code={json(run.input)} />
            </DetailsSection>
            {run.steps.map((step, index) => {
              const way = wayLabel(step.definition, step.way);
              return (
                <DetailsSection
                  key={`${step.block}:${index}`}
                  title={step.label}
                  aside={<RunState status={step.status} />}
                  collapsible
                  defaultOpen={step.status === 'failed'}
                >
                  <DetailsList>
                    {way && (
                      <DetailsItem label={t('workflows.wentOn', undefined, 'Went on by')}>
                        {way}
                      </DetailsItem>
                    )}
                    {step.finishedAt && (
                      <DetailsItem label={t('workflows.took', undefined, 'Took')}>
                        {took(step.startedAt, step.finishedAt)}
                      </DetailsItem>
                    )}
                    {step.attempts > 1 && (
                      <DetailsItem label={t('workflows.attempts', undefined, 'Tries')}>
                        {step.attempts}
                      </DetailsItem>
                    )}
                  </DetailsList>
                  {step.error && <AlertMessage tone="error">{step.error}</AlertMessage>}
                  {step.input !== null && (
                    <>
                      <FieldDescription>
                        {t('workflows.values', undefined, 'Values it got')}
                      </FieldDescription>
                      <CodeBlock language="json" code={json(step.input)} />
                    </>
                  )}
                  {step.output !== null && (
                    <>
                      <FieldDescription>
                        {t('workflows.result', undefined, 'Result')}
                      </FieldDescription>
                      <CodeBlock language="json" code={json(step.output)} />
                    </>
                  )}
                </DetailsSection>
              );
            })}
          </>
        )}
      </div>
    </SidePanel>
  );
}
