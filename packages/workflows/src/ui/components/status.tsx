'use client';
import { useTranslation } from '@bitakit/ui';
import { StatusChip, type StatusTone } from '@bitakit/ui/components';
import type { WorkflowRunStatus, WorkflowSummary } from '../../index.js';

const locale = () =>
  typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined;
/** A moment as the person's language writes it. */
export const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
    : '';

/** Never published, on, off, or on with later changes that do not run yet. */
export function WorkflowState({
  workflow,
}: {
  workflow: Pick<WorkflowSummary, 'enabled' | 'revision' | 'publishedRevision'>;
}) {
  const t = useTranslation();
  if (!workflow.publishedRevision)
    return <StatusChip tone="neutral">{t('workflows.draft', undefined, 'Draft')}</StatusChip>;
  if (!workflow.enabled)
    return <StatusChip tone="warning">{t('workflows.off', undefined, 'Off')}</StatusChip>;
  return workflow.revision > workflow.publishedRevision ? (
    <StatusChip tone="info">
      {t('workflows.onChanged', undefined, 'On · changes not published')}
    </StatusChip>
  ) : (
    <StatusChip tone="success">{t('workflows.on', undefined, 'On')}</StatusChip>
  );
}

const tones: Record<WorkflowRunStatus, StatusTone> = {
  queued: 'neutral',
  running: 'info',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'warning',
};
/** A run's or a step's state. */
export function RunState({ status }: { status: WorkflowRunStatus }) {
  const t = useTranslation();
  const labels: Record<WorkflowRunStatus, string> = {
    queued: t('workflows.queued', undefined, 'Waiting'),
    running: t('workflows.running', undefined, 'Running'),
    succeeded: t('workflows.succeeded', undefined, 'Succeeded'),
    failed: t('workflows.failed', undefined, 'Failed'),
    cancelled: t('workflows.cancelled', undefined, 'Stopped'),
  };
  return <StatusChip tone={tones[status]}>{labels[status]}</StatusChip>;
}

/** An operation's message, or a plain one. */
export const reason = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;
