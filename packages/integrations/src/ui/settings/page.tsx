'use client';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { isOperationError, type Confirmation } from '@bitakit/core';
import { useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  ConfirmDialog,
  CopyField,
  DetailsItem,
  DetailsList,
  DetailsSection,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  SidePanel,
  Skeleton,
  StatusChip,
  Switch,
} from '@bitakit/ui/components';
import FloppyIcon from 'reicon-react/icons/Floppy';
import Link2Icon from 'reicon-react/icons/Link2';
import PlugIcon from 'reicon-react/icons/Plug';
import Trash4Icon from 'reicon-react/icons/Trash4';
import type { IntegrationsOverview, IntegrationView } from '../../index.js';
import type { IntegrationsManage } from '../../services/manage.js';

// Settings › Organization › Integrations: the services the app can connect to. A row opens its
// side panel: the fields (secret ones are never shown again), the address the service sends its
// requests to, pausing, disconnecting, and what the service brings for workflows.

const locale = () =>
  typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined;
const absolute = (path: string) =>
  typeof window === 'undefined' ? path : new URL(path, window.location.origin).toString();

function State({ item }: { item: IntegrationView }) {
  const t = useTranslation();
  if (!item.connection)
    return (
      <StatusChip tone="neutral">
        {t('integrations.notConnected', undefined, 'Not connected')}
      </StatusChip>
    );
  return item.connection.enabled ? (
    <StatusChip tone="success">{t('integrations.connected', undefined, 'Connected')}</StatusChip>
  ) : (
    <StatusChip tone="warning">{t('integrations.paused', undefined, 'Paused')}</StatusChip>
  );
}

export default function IntegrationsSettingsPage() {
  const t = useTranslation();
  const manage = useService('integrations.manage') as IntegrationsManage | undefined;
  const [state, setState] = useState<IntegrationsOverview | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ forbidden: boolean; message: string } | null>(
    null,
  );
  // The open panel: which integration, and a new key each time it opens (a fresh form).
  const [opened, setOpened] = useState<{ id: string; at: number } | null>(null);
  const [visible, setVisible] = useState(false);

  const load = useCallback(async () => {
    if (!manage) return;
    setLoadFailure(null);
    try {
      setState(await manage.overview());
    } catch (error) {
      setLoadFailure({
        forbidden: isOperationError(error) && error.code === 'FORBIDDEN',
        message: isOperationError(error) ? error.message : '',
      });
    }
  }, [manage]);
  useEffect(() => void load(), [load]);

  const replace = (next: IntegrationView) =>
    setState((current) =>
      current
        ? { ...current, items: current.items.map((item) => (item.id === next.id ? next : item)) }
        : current,
    );

  if (loadFailure?.forbidden)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PlugIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t('integrations.title', undefined, 'Integrations')}</EmptyTitle>
          <EmptyDescription>
            {t(
              'integrations.forbidden',
              undefined,
              "Only the people who manage the organization's integrations see them.",
            )}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  if (loadFailure)
    return (
      <AlertMessage
        tone="error"
        title={t('integrations.loadFailed', undefined, 'The integrations could not be loaded.')}
        action={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {t('integrations.tryAgain', undefined, 'Try again')}
          </Button>
        }
      >
        {loadFailure.message}
      </AlertMessage>
    );
  if (!state)
    return (
      <FieldGroup aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </FieldGroup>
    );
  if (!state.items.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PlugIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t('integrations.none', undefined, 'No integrations')}</EmptyTitle>
          <EmptyDescription>
            {t('integrations.noneText', undefined, 'This app offers no services to connect to.')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  const selected = opened ? state.items.find((item) => item.id === opened.id) : undefined;
  return (
    <FieldGroup>
      {!state.secretsAvailable && (
        <AlertMessage
          tone="warning"
          title={t('integrations.noSecrets', undefined, 'Secret fields cannot be kept')}
        >
          {t(
            'integrations.noSecretsText',
            undefined,
            'The app needs its secret box (BITAKIT_SECRETS_KEY) before keys can be saved.',
          )}
        </AlertMessage>
      )}
      <ItemGroup className="gap-2">
        {state.items.map((item) => (
          <Item key={item.id} asChild variant="outline">
            <button
              type="button"
              onClick={() => {
                setOpened({ id: item.id, at: Date.now() });
                setVisible(true);
              }}
            >
              <ItemMedia variant="icon">
                <PlugIcon aria-hidden="true" />
              </ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="max-w-full">
                  <span className="truncate">{item.label}</span>
                </ItemTitle>
                {item.description && <ItemDescription>{item.description}</ItemDescription>}
              </ItemContent>
              <ItemActions>
                <State item={item} />
              </ItemActions>
            </button>
          </Item>
        ))}
      </ItemGroup>
      {selected && opened && (
        <Connection
          key={`${opened.id}:${opened.at}`}
          item={selected}
          open={visible}
          secretsAvailable={state.secretsAvailable}
          manage={manage!}
          onChange={replace}
          onReload={() => void load()}
          onClose={() => setVisible(false)}
        />
      )}
    </FieldGroup>
  );
}

function Connection({
  item: current,
  open,
  secretsAvailable,
  manage,
  onChange,
  onReload,
  onClose,
}: {
  item: IntegrationView;
  open: boolean;
  secretsAvailable: boolean;
  manage: IntegrationsManage;
  onChange(next: IntegrationView): void;
  onReload(): void;
  onClose(): void;
}) {
  const t = useTranslation();
  const id = useId();
  // While the panel closes it keeps what it showed: a disconnect does not flash an empty form.
  const [kept, setKept] = useState(current);
  useEffect(() => {
    if (open) setKept(current);
  }, [open, current]);
  const item = open ? current : kept;
  const connection = item.connection;
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...connection?.settings,
  }));
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'pause' | 'disconnect' | null>(null);
  const [confirming, setConfirming] = useState<Confirmation | null>(null);

  const failed = (error: unknown) => {
    if (!isOperationError(error)) {
      setFailure(t('integrations.failed', undefined, 'That did not work. Try again.'));
      return;
    }
    const found: Record<string, string> = {};
    for (const issue of error.issues ?? [])
      if (typeof issue.path[0] === 'string') found[issue.path[0]] ??= issue.message;
    setIssues(found);
    setFailure(error.message);
    // Someone else changed it: the panel shows the current state, the person tries again.
    if (error.code === 'CONFLICT' || error.code === 'NOT_FOUND') onReload();
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('save');
    setFailure(null);
    setIssues({});
    try {
      const next = await manage.connect({
        integration: item.id,
        settings: values,
        ...(connection ? { expectedVersion: connection.version } : {}),
      });
      onChange(next);
      setValues({ ...next.connection?.settings });
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  const toggle = async (active: boolean) => {
    if (!connection) return;
    setBusy('pause');
    setFailure(null);
    try {
      const change = { integration: item.id, expectedVersion: connection.version };
      onChange(await (active ? manage.resume(change) : manage.pause(change)));
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  const disconnect = async (accepted: boolean) => {
    setConfirming(null);
    if (!accepted || !connection) return;
    setBusy('disconnect');
    setFailure(null);
    try {
      await manage.disconnect({ integration: item.id, expectedVersion: connection.version });
      onChange({ ...item, connection: null });
      onClose();
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onClose();
      }}
      lockOutside={!!busy}
      title={item.label}
      description={item.description ?? undefined}
      footer={
        <>
          {connection && (
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              disabled={!!busy}
              onClick={() =>
                setConfirming({
                  title: t(
                    'integrations.disconnectTitle',
                    { name: item.label },
                    `Disconnect ${item.label}?`,
                  ),
                  description: t(
                    'integrations.disconnectText',
                    undefined,
                    'Its keys are removed and its requests are refused. Workflow steps that use it stop working.',
                  ),
                  destructive: true,
                  confirm: t('integrations.disconnect', undefined, 'Disconnect'),
                })
              }
            >
              <Trash4Icon aria-hidden="true" />
              {t('integrations.disconnect', undefined, 'Disconnect')}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={!!busy}>
            {t('integrations.cancel', undefined, 'Cancel')}
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={!!busy}>
            {connection ? <FloppyIcon aria-hidden="true" /> : <Link2Icon aria-hidden="true" />}
            {busy === 'save'
              ? t('integrations.saving', undefined, 'Saving…')
              : connection
                ? t('integrations.save', undefined, 'Save')
                : t('integrations.connect', undefined, 'Connect')}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={save}
        noValidate
        aria-busy={!!busy || undefined}
        className="flex min-w-0 flex-col gap-6"
      >
        {failure && (
          <AlertMessage tone="error" onDismiss={() => setFailure(null)}>
            {failure}
          </AlertMessage>
        )}
        {connection && (
          <DetailsSection title={t('integrations.connection', undefined, 'Connection')}>
            <FieldGroup>
              <DetailsList>
                <DetailsItem label={t('integrations.status', undefined, 'Status')}>
                  <State item={item} />
                </DetailsItem>
                {connection.address && (
                  <DetailsItem label={t('integrations.lastEvent', undefined, 'Last event')}>
                    {connection.lastEventAt
                      ? new Date(connection.lastEventAt).toLocaleString(locale())
                      : t('integrations.noEvent', undefined, 'None yet')}
                  </DetailsItem>
                )}
              </DetailsList>
              <Field orientation="horizontal">
                <Switch
                  id={`${id}-active`}
                  checked={connection.enabled}
                  disabled={!!busy}
                  onCheckedChange={(checked: boolean) => void toggle(checked)}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`${id}-active`}>
                    {t('integrations.active', undefined, 'Active')}
                  </FieldLabel>
                  <FieldDescription>
                    {t(
                      'integrations.activeText',
                      undefined,
                      'While paused, its requests are answered and dropped and its actions refuse.',
                    )}
                  </FieldDescription>
                </FieldContent>
              </Field>
              {connection.address && (
                <Field>
                  <FieldTitle>
                    {t('integrations.address', undefined, 'Address for its requests')}
                  </FieldTitle>
                  <CopyField
                    label={t('integrations.address', undefined, 'Address for its requests')}
                    value={absolute(connection.address)}
                  />
                  <FieldDescription>
                    {t(
                      'integrations.addressText',
                      undefined,
                      'Enter it at the service, where it sends its events.',
                    )}
                  </FieldDescription>
                </Field>
              )}
            </FieldGroup>
          </DetailsSection>
        )}
        <DetailsSection title={t('integrations.fields', undefined, 'Keys and settings')}>
          <FieldGroup>
            {item.fields.map((field) => {
              const kept = field.secret && connection?.secrets[field.key];
              const issue = issues[field.key];
              return (
                <Field key={field.key} data-invalid={!!issue || undefined}>
                  <FieldLabel htmlFor={`${id}-${field.key}`}>
                    {field.optional
                      ? t(
                          'integrations.optional',
                          { name: field.label },
                          `${field.label} (optional)`,
                        )
                      : field.label}
                  </FieldLabel>
                  <Input
                    id={`${id}-${field.key}`}
                    type={field.secret ? 'password' : 'text'}
                    autoComplete="off"
                    spellCheck={false}
                    value={values[field.key] ?? ''}
                    placeholder={
                      kept
                        ? t('integrations.kept', undefined, 'Saved – leave empty to keep it')
                        : (field.placeholder ?? undefined)
                    }
                    aria-invalid={!!issue || undefined}
                    disabled={!!busy || (field.secret && !secretsAvailable)}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [field.key]: event.target.value }))
                    }
                  />
                  {field.description && <FieldDescription>{field.description}</FieldDescription>}
                  {issue && <FieldError>{issue}</FieldError>}
                </Field>
              );
            })}
          </FieldGroup>
        </DetailsSection>
        {item.events.length > 0 && (
          <DetailsSection title={t('integrations.events', undefined, 'Events it sends')}>
            <ItemGroup>
              {item.events.map((event) => (
                <Item key={event.type} size="xs">
                  <ItemContent className="min-w-0">
                    <ItemTitle>{event.label}</ItemTitle>
                    <ItemDescription>{event.type}</ItemDescription>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </DetailsSection>
        )}
        {item.actions.length > 0 && (
          <DetailsSection title={t('integrations.actions', undefined, 'Steps for workflows')}>
            <ItemGroup>
              {item.actions.map((action) => (
                <Item key={action.id} size="xs">
                  <ItemContent className="min-w-0">
                    <ItemTitle>{action.label}</ItemTitle>
                    {action.description && <ItemDescription>{action.description}</ItemDescription>}
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </DetailsSection>
        )}
      </form>
      <ConfirmDialog request={confirming} onAnswer={(accepted) => void disconnect(accepted)} />
    </SidePanel>
  );
}
