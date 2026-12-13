'use client';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type { CanvasSession } from '@bitakit/canvas';
import { isOperationError, type Confirmation } from '@bitakit/core';
import { useBitaKitNavigation, useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  BackLink,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  PageHeader,
  SidePanel,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@bitakit/ui/components';
import Edit2Icon from 'reicon-react/icons/Edit2';
import FlaskIcon from 'reicon-react/icons/Flask';
import FloppyIcon from 'reicon-react/icons/Floppy';
import HierarchyIcon from 'reicon-react/icons/Hierarchy';
import MoreIcon from 'reicon-react/icons/More';
import PlayIcon from 'reicon-react/icons/Play';
import SendIcon from 'reicon-react/icons/Send';
import ToggleOffIcon from 'reicon-react/icons/ToggleOff';
import ToggleOnIcon from 'reicon-react/icons/ToggleOn';
import Trash4Icon from 'reicon-react/icons/Trash4';
import {
  builtIn,
  workflowCanvasView,
  type WorkflowCatalog,
  type WorkflowCatalogEntry,
  type WorkflowGraph,
  type WorkflowView,
} from '../../index.js';
import { insertStep, linkOut, removeStep, withValues } from '../../path.js';
import type { WorkflowsManage } from '../../services/manage.js';
import { reason, WorkflowState, when } from './status.js';
import { StepPicker, StepSettings } from './workflow-panels.js';
import { entryOf, WorkflowPath } from './workflow-path.js';
import { WorkflowRuns } from './workflow-runs.js';

const listPath = '/workflows';

type Loaded =
  | { status: 'loading' }
  | { status: 'error'; error: string; missing: boolean }
  | { status: 'ready'; view: WorkflowView; catalog: WorkflowCatalog };
/** The open side panel; a new `at` each time one opens gives a fresh form. */
type Panel =
  | { kind: 'step'; block: string; at: number }
  | { kind: 'add'; after: { block: string; way: string }; at: number }
  | { kind: 'details'; at: number };
type Notice = { tone: 'error' | 'success'; title: string; text?: string };

/**
 * One workflow: its steps as a path (the draft) and its runs. Each change of the steps is saved
 * at once; publishing makes the draft the version that runs.
 */
export function WorkflowEditor({ id }: { id: string }) {
  const t = useTranslation();
  const manage = useService('workflows.manage') as WorkflowsManage | undefined;
  const { Link, navigate } = useBitaKitNavigation();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<'steps' | 'runs'>('steps');
  const [busy, setBusy] = useState<
    'save' | 'publish' | 'start' | 'try' | 'switch' | 'remove' | null
  >(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [problems, setProblems] = useState<Record<string, string[]>>({});
  const [panel, setPanel] = useState<Panel | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [run, setRun] = useState<{ id: string; at: number } | null>(null);
  const canvas = useService('canvas.session') as CanvasSession | undefined;
  const viewId = useId();
  const active = loaded.status === 'ready' && loaded.view.id === id && tab === 'steps' && !!manage;
  const current = useRef<{ view: WorkflowView; selected: string | null } | null>(null);
  // A selection change updates the mounted view without resetting its local draft revision.
  useLayoutEffect(() => {
    current.current =
      loaded.status === 'ready'
        ? { view: loaded.view, selected: panelOpen && panel?.kind === 'step' ? panel.block : null }
        : null;
  }, [loaded, panelOpen, panel]);
  useLayoutEffect(() => {
    if (canvas && active)
      return canvas.attach(workflowCanvasView(viewId, id, () => current.current!));
  }, [canvas, active, viewId, id]);
  const [confirming, setConfirming] = useState<{ request: Confirmation; then(): void } | null>(
    null,
  );

  useEffect(() => {
    if (!manage) return;
    let current = true;
    setLoaded({ status: 'loading' });
    Promise.all([manage.get({ id }), manage.catalog()])
      .then(([view, catalog]) => current && setLoaded({ status: 'ready', view, catalog }))
      .catch(
        (error: unknown) =>
          current &&
          setLoaded({
            status: 'error',
            error: reason(error, ''),
            missing: isOperationError(error) && error.code === 'NOT_FOUND',
          }),
      );
    return () => {
      current = false;
    };
  }, [manage, id, attempt]);
  const go = useCallback(
    (href: string) => (navigate ? navigate(href) : window.location.assign(href)),
    [navigate],
  );
  const back = (
    <BackLink href={listPath} as={Link ?? 'a'}>
      {t('workflows.all', undefined, 'All workflows')}
    </BackLink>
  );

  if (loaded.status === 'loading' || !manage)
    return (
      <div
        aria-busy="true"
        aria-label={t('workflows.opening', undefined, 'Opening the workflow')}
        className="flex flex-col gap-4"
      >
        {back}
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  if (loaded.status === 'error')
    return (
      <div className="flex flex-col gap-4">
        {back}
        {loaded.missing ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HierarchyIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {t('workflows.missing', undefined, 'There is no such workflow')}
              </EmptyTitle>
              <EmptyDescription>
                {t(
                  'workflows.missingText',
                  undefined,
                  'It was deleted, or it belongs to another organization.',
                )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <AlertMessage
            tone="error"
            title={t('workflows.openFailed', undefined, 'The workflow could not be opened.')}
            action={
              <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                {t('workflows.tryAgain', undefined, 'Try again')}
              </Button>
            }
          >
            {loaded.error}
          </AlertMessage>
        )}
      </div>
    );

  const { view, catalog } = loaded;
  const replace = (next: WorkflowView) =>
    setLoaded((current) => (current.status === 'ready' ? { ...current, view: next } : current));
  const failed = (error: unknown) => {
    setNotice({
      tone: 'error',
      title: reason(error, t('workflows.failed', undefined, 'That did not work. Try again.')),
    });
    // Someone else changed it: show what is there now.
    if (isOperationError(error) && (error.code === 'CONFLICT' || error.code === 'NOT_FOUND'))
      setAttempt((count) => count + 1);
  };
  /** Saves the draft's steps; answers whether it worked. */
  const saveGraph = async (graph: WorkflowGraph) => {
    setBusy('save');
    setNotice(null);
    try {
      replace(await manage.save({ id: view.id, expectedVersion: view.version, graph }));
      return true;
    } catch (error) {
      failed(error);
      return false;
    } finally {
      setBusy(null);
    }
  };
  const forget = (blocks: readonly string[]) =>
    setProblems((current) =>
      Object.fromEntries(Object.entries(current).filter(([block]) => !blocks.includes(block))),
    );
  const open = (next: Panel) => {
    setPanel(next);
    setPanelOpen(true);
  };
  const close = () => setPanelOpen(false);

  const publish = async () => {
    setBusy('publish');
    setNotice(null);
    try {
      replace(await manage.publish({ id: view.id, expectedVersion: view.version }));
      setProblems({});
      setNotice({
        tone: 'success',
        title: t('workflows.publishedNow', undefined, 'Published. This version runs from now on.'),
      });
    } catch (error) {
      if (isOperationError(error) && error.issues?.length) {
        const found: Record<string, string[]> = {};
        const general: string[] = [];
        for (const issue of error.issues) {
          const block = typeof issue.path[0] === 'string' ? issue.path[0] : null;
          if (block) (found[block] ??= []).push(issue.message);
          else general.push(issue.message);
        }
        setProblems(found);
        setNotice({
          tone: 'error',
          title: error.message,
          text:
            general.join(' ') ||
            t(
              'workflows.seeMarked',
              undefined,
              'The steps marked “Needs attention” say what is missing.',
            ),
        });
      } else failed(error);
    } finally {
      setBusy(null);
    }
  };
  const runNow = async () => {
    setBusy('start');
    setNotice(null);
    try {
      const started = await manage.start({ id: view.id });
      setTab('runs');
      setRun({ id: started.id, at: Date.now() });
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  // A test of the draft: what each step would do, nothing leaves the app.
  const tryDraft = async () => {
    setBusy('try');
    setNotice(null);
    try {
      const tried = await manage.try({ id: view.id });
      setTab('runs');
      setRun({ id: tried.id, at: Date.now() });
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  const toggle = async () => {
    setBusy('switch');
    setNotice(null);
    try {
      replace(
        await manage.switch({ id: view.id, enabled: !view.enabled, expectedVersion: view.version }),
      );
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  const remove = () =>
    setConfirming({
      request: {
        title: t('workflows.deleteTitle', { name: view.name }, `Delete “${view.name}”?`),
        description: t(
          'workflows.deleteText',
          undefined,
          'Its runs are deleted with it, and nothing starts it any more.',
        ),
        destructive: true,
        confirm: t('workflows.delete', undefined, 'Delete'),
      },
      then: async () => {
        setBusy('remove');
        try {
          await manage.remove({ id: view.id, expectedVersion: view.version });
          go(listPath);
        } catch (error) {
          failed(error);
          setBusy(null);
        }
      },
    });

  const choose = async (entry: WorkflowCatalogEntry) => {
    if (panel?.kind !== 'add') return;
    const values = Object.fromEntries(
      entry.fields
        .filter((field) => field.default !== undefined)
        .map((field) => [field.key, field.default]),
    );
    let inserted: { graph: WorkflowGraph; id: string };
    try {
      inserted = insertStep(view.graph, panel.after, {
        definition: entry.id,
        ways: entry.ways.map((way) => way.id),
        values: values as WorkflowGraph['blocks'][number]['values'],
      });
    } catch (error) {
      setNotice({ tone: 'error', title: reason(error, '') });
      return;
    }
    if (!(await saveGraph(inserted.graph))) return;
    // A step with settings opens them next.
    if (entry.fields.some((field) => field.kind !== 'other'))
      open({ kind: 'step', block: inserted.id, at: Date.now() });
    else close();
  };
  const removeBlock = (block: string) => {
    const found = view.graph.blocks.find((item) => item.id === block);
    const entry = found ? entryOf(catalog, view.graph, found) : undefined;
    const result = removeStep(view.graph, block, { lanes: (entry?.ways.length ?? 0) > 1 });
    const label = entry?.entry?.label ?? block;
    const apply = async () => {
      if (!(await saveGraph(result.graph))) return;
      forget(result.removed);
      if (panel?.kind === 'step' && result.removed.includes(panel.block)) close();
    };
    if (result.removed.length > 1)
      setConfirming({
        request: {
          title: t(
            'workflows.removeTitle',
            { name: label, count: result.removed.length - 1 },
            `Remove “${label}” and the ${result.removed.length - 1} steps on its ways?`,
          ),
          description: t(
            'workflows.removeText',
            undefined,
            'The steps that only it leads to are removed with it. The published version keeps running until you publish.',
          ),
          destructive: true,
          confirm: t('workflows.remove', undefined, 'Remove'),
        },
        then: () => void apply(),
      });
    else void apply();
  };

  const start = view.graph.blocks.find((block) => entryOf(catalog, view.graph, block).trigger);
  const byHand = start?.definition === builtIn.manual || view.manual;
  const changed = view.revision !== view.publishedRevision;
  const waiting =
    start?.definition === builtIn.manual
      ? t('workflows.waitManual', undefined, 'Once it is published, start it with “Run now”.')
      : start?.definition === builtIn.schedule
        ? t(
            'workflows.waitSchedule',
            undefined,
            'Once it is published and on, it runs at the times of its schedule.',
          )
        : t(
            'workflows.waitEvent',
            { name: view.trigger ?? '' },
            `Once it is published and on, it runs each time “${view.trigger ?? ''}” happens.`,
          );
  const placeOf = (after: { block: string; way: string }) => {
    const source = view.graph.blocks.find((block) => block.id === after.block);
    const found = source ? entryOf(catalog, view.graph, source) : undefined;
    const label = found?.entry?.label ?? after.block;
    const way =
      found && found.ways.length > 1 ? found.ways.find((item) => item.id === after.way) : undefined;
    return way
      ? t(
          'workflows.placeWay',
          { name: label, way: way.label },
          `It runs on “${way.label}” of “${label}”.`,
        )
      : t('workflows.placeAfter', { name: label }, `It runs after “${label}”.`);
  };
  const openedBlock =
    panel?.kind === 'step'
      ? view.graph.blocks.find((block) => block.id === panel.block)
      : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-6 pb-8">
      <PageHeader
        before={back}
        title={view.name}
        subtitle={
          <span className="flex min-w-0 flex-col gap-2">
            {view.description && <span>{view.description}</span>}
            <span className="flex flex-wrap items-center gap-2">
              <WorkflowState workflow={view} />
              {view.publishedAt && (
                <span>
                  {t(
                    'workflows.publishedAt',
                    { when: when(view.publishedAt) },
                    `Published ${when(view.publishedAt)}`,
                  )}
                </span>
              )}
            </span>
          </span>
        }
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            {byHand && (
              <Button
                variant="outline"
                disabled={!!busy || !view.manual || !view.enabled}
                onClick={() => void runNow()}
              >
                <PlayIcon aria-hidden="true" data-icon="inline-start" />
                {busy === 'start'
                  ? t('workflows.starting', undefined, 'Starting…')
                  : t('workflows.runNow', undefined, 'Run now')}
              </Button>
            )}
            <Button variant="outline" disabled={!!busy} onClick={() => void tryDraft()}>
              <FlaskIcon aria-hidden="true" data-icon="inline-start" />
              {busy === 'try'
                ? t('workflows.trying', undefined, 'Trying…')
                : t('workflows.try', undefined, 'Try')}
            </Button>
            <Button disabled={!!busy || !changed} onClick={() => void publish()}>
              <SendIcon aria-hidden="true" data-icon="inline-start" />
              {busy === 'publish'
                ? t('workflows.publishing', undefined, 'Publishing…')
                : t('workflows.publish', undefined, 'Publish')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!!busy}
                  aria-label={t('workflows.more', undefined, 'More actions')}
                >
                  <MoreIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => open({ kind: 'details', at: Date.now() })}>
                  <Edit2Icon aria-hidden="true" />
                  {t('workflows.rename', undefined, 'Name and description')}
                </DropdownMenuItem>
                {view.publishedRevision > 0 && (
                  <DropdownMenuItem onSelect={() => void toggle()}>
                    {view.enabled ? (
                      <ToggleOffIcon aria-hidden="true" />
                    ) : (
                      <ToggleOnIcon aria-hidden="true" />
                    )}
                    {view.enabled
                      ? t('workflows.turnOff', undefined, 'Turn off')
                      : t('workflows.turnOn', undefined, 'Turn on')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={remove}>
                  <Trash4Icon aria-hidden="true" />
                  {t('workflows.deleteWorkflow', undefined, 'Delete workflow')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />
      {notice && (
        <AlertMessage tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
          {notice.text}
        </AlertMessage>
      )}
      <Tabs value={tab} onValueChange={(next) => setTab(next === 'runs' ? 'runs' : 'steps')}>
        <TabsList>
          <TabsTrigger value="steps">{t('workflows.steps', undefined, 'Steps')}</TabsTrigger>
          <TabsTrigger value="runs">{t('workflows.runs', undefined, 'Runs')}</TabsTrigger>
        </TabsList>
        <TabsContent value="steps">
          <WorkflowPath
            graph={view.graph}
            catalog={catalog}
            problems={problems}
            busy={!!busy}
            onEdit={(block) => open({ kind: 'step', block, at: Date.now() })}
            onAdd={(after) => open({ kind: 'add', after, at: Date.now() })}
            onRemove={removeBlock}
          />
        </TabsContent>
        <TabsContent value="runs">
          <WorkflowRuns
            manage={manage}
            workflowId={view.id}
            catalog={catalog}
            waiting={waiting}
            opened={run}
            onOpen={setRun}
          />
        </TabsContent>
      </Tabs>
      {panel?.kind === 'add' && (
        <StepPicker
          key={panel.at}
          open={panelOpen}
          catalog={catalog}
          place={placeOf(panel.after)}
          continues={!!linkOut(view.graph, panel.after.block, panel.after.way)}
          onChoose={(entry) => void choose(entry)}
          onClose={close}
        />
      )}
      {panel?.kind === 'step' && openedBlock && entryOf(catalog, view.graph, openedBlock).entry && (
        <StepSettings
          key={panel.at}
          open={panelOpen}
          block={openedBlock}
          graph={view.graph}
          catalog={catalog}
          problems={problems[openedBlock.id] ?? []}
          busy={!!busy}
          onSave={async (values) => {
            const saved = await saveGraph(withValues(view.graph, openedBlock.id, values));
            if (saved) forget([openedBlock.id]);
            return saved;
          }}
          onRemove={() => removeBlock(openedBlock.id)}
          onClose={close}
        />
      )}
      {panel?.kind === 'details' && (
        <DetailsPanel
          key={panel.at}
          open={panelOpen}
          view={view}
          busy={!!busy}
          onSave={async (name, description) => {
            setBusy('save');
            setNotice(null);
            try {
              replace(
                await manage.save({
                  id: view.id,
                  expectedVersion: view.version,
                  name,
                  description,
                }),
              );
              return true;
            } catch (error) {
              failed(error);
              return false;
            } finally {
              setBusy(null);
            }
          }}
          onClose={close}
        />
      )}
      <ConfirmDialog
        request={confirming?.request ?? null}
        onAnswer={(accepted) => {
          const next = confirming;
          setConfirming(null);
          if (accepted) next?.then();
        }}
      />
    </div>
  );
}

/** The workflow's name and description; the steps stay as they are. */
function DetailsPanel({
  open,
  view,
  busy,
  onSave,
  onClose,
}: {
  open: boolean;
  view: WorkflowView;
  busy: boolean;
  onSave(name: string, description: string): Promise<boolean>;
  onClose(): void;
}) {
  const t = useTranslation();
  const id = useId();
  const [name, setName] = useState(view.name);
  const [description, setDescription] = useState(view.description);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (await onSave(name.trim(), description.trim())) onClose();
  };
  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onClose();
      }}
      lockOutside={busy}
      title={t('workflows.rename', undefined, 'Name and description')}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t('workflows.cancel', undefined, 'Cancel')}
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={busy || !name.trim()}>
            <FloppyIcon aria-hidden="true" data-icon="inline-start" />
            {busy
              ? t('workflows.saving', undefined, 'Saving…')
              : t('workflows.save', undefined, 'Save')}
          </Button>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={save} noValidate className="flex min-w-0 flex-col gap-6">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{t('workflows.name', undefined, 'Name')}</FieldLabel>
            <Input
              id={`${id}-name`}
              required
              maxLength={180}
              value={name}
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
        </FieldGroup>
      </form>
    </SidePanel>
  );
}
