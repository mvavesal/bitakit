'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { isOperationError } from '@bitakit/core';
import { useService, useSetting, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  BarChart,
  Button,
  Card,
  CardContent,
  Checkbox,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  StatTiles,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@bitakit/ui/components';
import ExportIcon from 'reicon-react/icons/Export';
import FlashIcon from 'reicon-react/icons/Flash';
import ImportIcon from 'reicon-react/icons/Import';
import MagicStarIcon from 'reicon-react/icons/MagicStar';
import PeopleIcon from 'reicon-react/icons/People';
import RefreshIcon from 'reicon-react/icons/Refresh';
import {
  aiUsageRanges,
  chooseModel,
  type AiModelsView,
  type AiUsageRange,
  type AiUsageReport,
  type AiUsageSum,
} from '../../index.js';
import type { AiReports } from '../../services/reports.js';

// Settings › Organization › AI: which of the app's models the organization offers, and what its
// model calls used. Owners and admins change the offer; who sees the usage is the app's choice
// (permission `ai: ['read']`).

const locale = () =>
  typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined;
const failureOf = (error: unknown) => ({
  forbidden: isOperationError(error) && error.code === 'FORBIDDEN',
  message: isOperationError(error) ? error.message : '',
});

export default function AiSettingsPage() {
  const reports = useService('ai.reports') as AiReports | undefined;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <Models reports={reports} />
      <Usage reports={reports} />
    </div>
  );
}

function Models({ reports }: { reports: AiReports | undefined }) {
  const t = useTranslation();
  const offered = useSetting('ai.models');
  const preferred = useSetting('ai.defaultModel');
  const [view, setView] = useState<AiModelsView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const id = useId();
  const load = useCallback(async () => {
    if (!reports) return;
    setFailure(null);
    try {
      setView(await reports.connection());
    } catch (error) {
      setFailure(failureOf(error).message || 'failed');
    }
  }, [reports]);
  useEffect(() => {
    void load();
  }, [load]);

  const heading = (
    <h2 className="text-sm font-medium">{t('ai.models.title', undefined, 'Models')}</h2>
  );
  if (failure)
    return (
      <section className="flex flex-col gap-3">
        {heading}
        <AlertMessage
          title={t('ai.models.failed', undefined, 'The models could not be loaded.')}
          action={
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshIcon aria-hidden="true" />
              {t('ai.tryAgain', undefined, 'Try again')}
            </Button>
          }
        />
      </section>
    );
  if (!view)
    return (
      <section className="flex flex-col gap-3" aria-busy="true">
        {heading}
        <Skeleton className="h-36 w-full rounded-card" />
      </section>
    );
  if (!view.provider)
    return (
      <section className="flex flex-col gap-3">
        {heading}
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MagicStarIcon />
            </EmptyMedia>
            <EmptyTitle>{t('ai.off.title', undefined, 'No AI model is connected')}</EmptyTitle>
            <EmptyDescription>
              {t(
                'ai.off.text',
                undefined,
                'The app needs OPENROUTER_API_KEY or OPENAI_API_KEY on its server. Whoever runs the app sets it.',
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </section>
    );

  const known = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((model) => view.models.some((item) => item.id === model))
      : [];
  // Nothing stored: the organization offers every model of the app.
  const chosen = known(offered.value).length
    ? known(offered.value)
    : view.models.map((model) => model.id);
  const choices = view.models.filter((model) => chosen.includes(model.id));
  const current = chooseModel({
    organizationDefault: preferred.value,
    appDefault: view.default,
    offered: choices,
  });
  const locked = !offered.writable || !preferred.writable;
  const toggle = (model: string, on: boolean) => {
    const next = on ? [...new Set([...chosen, model])] : chosen.filter((item) => item !== model);
    if (next.length) void offered.set(next.length === view.models.length ? [] : next);
  };

  return (
    <section className="flex flex-col gap-3">
      {heading}
      <Card>
        <CardContent className="flex flex-col gap-6">
          {view.models.length > 1 ? (
            <FieldSet>
              <FieldLegend variant="label">
                {t('ai.models.offered', undefined, 'Offered to the organization')}
              </FieldLegend>
              <FieldDescription>
                {t(
                  'ai.models.offeredText',
                  undefined,
                  'People in the organization can work with these models. At least one stays on.',
                )}
              </FieldDescription>
              <FieldGroup className="gap-3">
                {view.models.map((model) => {
                  const on = chosen.includes(model.id);
                  return (
                    <Field key={model.id} orientation="horizontal">
                      <Checkbox
                        id={`${id}-${model.id}`}
                        checked={on}
                        disabled={locked || offered.pending || (on && chosen.length === 1)}
                        onCheckedChange={(value) => toggle(model.id, value === true)}
                      />
                      <FieldContent>
                        <FieldLabel htmlFor={`${id}-${model.id}`}>{model.label}</FieldLabel>
                        {model.description && (
                          <FieldDescription>{model.description}</FieldDescription>
                        )}
                      </FieldContent>
                    </Field>
                  );
                })}
              </FieldGroup>
            </FieldSet>
          ) : (
            <p className="text-sm">
              {t(
                'ai.models.single',
                { model: view.models[0]?.label ?? view.default },
                `The app offers one model: ${view.models[0]?.label ?? view.default}.`,
              )}
            </p>
          )}
          {choices.length > 1 && (
            <Field>
              <FieldLabel htmlFor={`${id}-default`}>
                {t('ai.models.default', undefined, 'Default model')}
              </FieldLabel>
              <Select
                value={current}
                disabled={locked || preferred.pending}
                onValueChange={(model) => void preferred.set(model)}
              >
                <SelectTrigger id={`${id}-default`} className="w-full sm:w-80">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                {t('ai.models.defaultText', undefined, 'Used when nobody chose another model.')}
              </FieldDescription>
            </Field>
          )}
          {locked && (
            <p className="text-sm text-muted-foreground">
              {t(
                'ai.models.locked',
                undefined,
                "Only people who manage the organization's settings can change this.",
              )}
            </p>
          )}
          {(offered.error || preferred.error) && (
            <AlertMessage title={t('ai.models.notSaved', undefined, 'The change was not saved.')} />
          )}
        </CardContent>
      </Card>
    </section>
  );
}

const rangeLabels: Record<AiUsageRange, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  month: 'This month',
  'last-month': 'Last month',
  '12m': 'Last 12 months',
};

function Usage({ reports }: { reports: AiReports | undefined }) {
  const t = useTranslation();
  const [range, setRange] = useState<AiUsageRange>('30d');
  const [report, setReport] = useState<AiUsageReport | null>(null);
  const [failure, setFailure] = useState<ReturnType<typeof failureOf> | null>(null);
  const ticket = useRef(0);
  const load = useCallback(async () => {
    if (!reports) return;
    const mine = ++ticket.current;
    setFailure(null);
    setReport(null);
    try {
      const next = await reports.usage({ range });
      if (mine === ticket.current) setReport(next);
    } catch (error) {
      if (mine === ticket.current) setFailure(failureOf(error));
    }
  }, [reports, range]);
  useEffect(() => {
    void load();
  }, [load]);

  const number = (value: number) => value.toLocaleString(locale());
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-sm font-medium">{t('ai.usage.title', undefined, 'Usage')}</h2>
      <Select value={range} onValueChange={(value) => setRange(value as AiUsageRange)}>
        <SelectTrigger className="w-44" aria-label={t('ai.usage.range', undefined, 'Period')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {aiUsageRanges.map((item) => (
            <SelectItem key={item} value={item}>
              {t(`ai.usage.ranges.${item}`, undefined, rangeLabels[item])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  if (failure?.forbidden)
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">{t('ai.usage.title', undefined, 'Usage')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'ai.usage.forbidden',
            undefined,
            "Your role does not show the organization's AI usage.",
          )}
        </p>
      </section>
    );
  return (
    <section className="flex min-w-0 flex-col gap-3">
      {header}
      {failure ? (
        <AlertMessage
          title={t('ai.usage.failed', undefined, 'The usage could not be loaded.')}
          action={
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshIcon aria-hidden="true" />
              {t('ai.tryAgain', undefined, 'Try again')}
            </Button>
          }
        />
      ) : !report ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-20 w-full rounded-card" />
          <Skeleton className="h-40 w-full rounded-card" />
        </div>
      ) : !report.totals.calls ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MagicStarIcon />
            </EmptyMedia>
            <EmptyTitle>{t('ai.usage.none', undefined, 'No AI calls in this period')}</EmptyTitle>
            <EmptyDescription>
              {t(
                'ai.usage.noneText',
                undefined,
                'Every call to a model shows up here: who asked, which model, and how many tokens.',
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <UsageReport report={report} number={number} />
      )}
    </section>
  );
}

function UsageReport({
  report,
  number,
}: {
  report: AiUsageReport;
  number: (value: number) => string;
}) {
  const t = useTranslation();
  const dates = new Intl.DateTimeFormat(
    locale(),
    report.granularity === 'month'
      ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
      : { day: 'numeric', month: 'short', timeZone: 'UTC' },
  );
  const label = (start: string) =>
    dates.format(new Date(`${start.length === 7 ? `${start}-01` : start}T12:00:00Z`));
  const person = (row: AiUsageReport['people'][number]) =>
    row.id.startsWith('system:')
      ? t('ai.usage.background', undefined, 'Background work')
      : row.name || t('ai.usage.formerMember', undefined, 'Former member');
  const sums = (row: AiUsageSum) => (
    <>
      <TableCell className="text-right tabular-nums">{number(row.calls)}</TableCell>
      <TableCell className="text-right tabular-nums">{number(row.inputTokens)}</TableCell>
      <TableCell className="text-right tabular-nums">{number(row.outputTokens)}</TableCell>
    </>
  );
  const heads = (
    <>
      <TableHead className="text-right">{t('ai.usage.calls', undefined, 'Calls')}</TableHead>
      <TableHead className="text-right">{t('ai.usage.sent', undefined, 'Tokens sent')}</TableHead>
      <TableHead className="text-right">
        {t('ai.usage.written', undefined, 'Tokens written')}
      </TableHead>
    </>
  );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <StatTiles
        label={t('ai.usage.inNumbers', undefined, 'AI usage in numbers')}
        locale={locale()}
        tiles={[
          {
            label: t('ai.usage.calls', undefined, 'Calls'),
            value: report.totals.calls,
            icon: <FlashIcon />,
          },
          {
            label: t('ai.usage.sent', undefined, 'Tokens sent'),
            value: report.totals.inputTokens,
            icon: <ExportIcon />,
          },
          {
            label: t('ai.usage.written', undefined, 'Tokens written'),
            value: report.totals.outputTokens,
            icon: <ImportIcon />,
          },
          {
            label: t('ai.usage.people', undefined, 'People'),
            value: report.totals.people,
            icon: <PeopleIcon />,
          },
        ]}
      />
      <Card size="sm">
        <CardContent>
          <BarChart
            title={t('ai.usage.tokens', undefined, 'Tokens')}
            unit={
              report.granularity === 'month'
                ? t('ai.usage.perMonth', undefined, 'per month')
                : t('ai.usage.perDay', undefined, 'per day')
            }
            locale={locale()}
            points={report.series.map((slot) => ({
              key: slot.start,
              label: label(slot.start),
              value: slot.inputTokens + slot.outputTokens,
            }))}
          />
        </CardContent>
      </Card>
      <Card size="sm">
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('ai.usage.person', undefined, 'Person')}</TableHead>
                {heads}
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.people.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-64 truncate">{person(row)}</TableCell>
                  {sums(row)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card size="sm">
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('ai.usage.model', undefined, 'Model')}</TableHead>
                {heads}
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.models.map((row) => (
                <TableRow key={`${row.provider} ${row.model}`}>
                  <TableCell className="max-w-64 truncate" title={row.model}>
                    {row.label}
                  </TableCell>
                  {sums(row)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {report.places.length > 0 && (
        <Card size="sm">
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {report.placeLabel || t('ai.usage.place', undefined, 'Place')}
                  </TableHead>
                  {heads}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.places.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-64 truncate">{row.name || row.id}</TableCell>
                    {sums(row)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
