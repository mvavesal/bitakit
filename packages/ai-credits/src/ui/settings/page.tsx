'use client';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { isOperationError } from '@bitakit/core';
import { useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  BarChart,
  Button,
  Card,
  CardContent,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  Progress,
  Segmented,
  SidePanel,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@bitakit/ui/components';
import CardIcon from 'reicon-react/icons/Card';
import CoinsIcon from 'reicon-react/icons/Coins';
import Edit2Icon from 'reicon-react/icons/Edit2';
import FloppyIcon from 'reicon-react/icons/Floppy';
import RefreshIcon from 'reicon-react/icons/Refresh';
import {
  daysLeft,
  packPrice,
  wholeCredits,
  type AiCreditEntry,
  type AiCreditOverview,
  type CreditLimitRow,
  type CreditLimitsOverview,
  type CreditMeter,
  type CreditPack,
  type CreditPacks,
  type LimitScope,
} from '../../index.js';
import type { AiCreditsBalance } from '../../services/balance.js';

// Settings › Organization › AI credits. For those who may see them: what is left, what was used
// today, this month and per day, buying packs, the monthly limits and the credits added. Everyone
// else sees their own use this month. Credits arrive from the payment provider, never on the
// browser's word: back from paying, the server reads the payment from the provider itself.

type Outcome = 'paid' | 'canceled' | null;
type Mode = 'default' | 'own' | 'none';
type Target = { scope: LimitScope; id: string; name: string; limit: number | null; own: boolean };
type Translate = ReturnType<typeof useTranslation>;

const locale = () =>
  typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined;
const number = (value: number) => value.toLocaleString(locale());
const outcomeOf = (): Outcome => {
  const value = new URLSearchParams(window.location.search).get('billing');
  return value === 'paid' || value === 'canceled' ? value : null;
};
const sessionOf = () => new URLSearchParams(window.location.search).get('session') ?? '';
const forgetOutcome = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('billing');
  url.searchParams.delete('session');
  window.history.replaceState(window.history.state, '', url);
};
const tone = (used: number) => (used >= 1 ? 'danger' : used >= 0.8 ? 'warning' : 'default');
// From the same whole number the table shows, so "11 of 20" reads as 55 %.
const shareOf = (row: { used: number; limit: number | null }) =>
  row.limit === null
    ? null
    : row.limit <= 0
      ? 1
      : Math.min(1, wholeCredits(row.used, true) / row.limit);
const day = (iso: string) =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T12:00:00Z`),
  );

export default function AiCreditsSettingsPage() {
  const t = useTranslation();
  const api = useService('ai-credits.balance') as AiCreditsBalance | undefined;
  const [data, setData] = useState<AiCreditOverview | null>(null);
  const [failure, setFailure] = useState<{ forbidden: boolean } | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [added, setAdded] = useState(false);
  const load = useCallback(async () => {
    if (!api) return;
    setFailure(null);
    try {
      setData(await api.overview());
    } catch (error) {
      setFailure({ forbidden: isOperationError(error) && error.code === 'FORBIDDEN' });
    }
  }, [api]);
  useEffect(() => {
    const found = outcomeOf();
    const session = sessionOf();
    setOutcome(found);
    // Back from paying: the payment is read from the provider first, so the credits are there at once.
    if (api && found === 'paid' && session)
      void api
        .confirm({ session })
        .then(
          (result) => setAdded(result.handled),
          () => undefined,
        )
        .finally(() => void load());
    else void load();
  }, [api, load]);

  if (failure?.forbidden) return <OwnMeter api={api} />;
  if (failure)
    return (
      <AlertMessage
        tone="error"
        title={t('aiCredits.failed', undefined, 'The AI credits could not be loaded.')}
        action={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshIcon aria-hidden="true" />
            {t('aiCredits.tryAgain', undefined, 'Try again')}
          </Button>
        }
      />
    );
  if (!data)
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-36 w-full rounded-card" />
        <Skeleton className="h-40 w-full rounded-card" />
      </div>
    );
  const empty = data.level === 'empty' || data.balance <= 0;
  const low = !empty && data.level === 'low';
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {outcome && (
        <AlertMessage
          tone={outcome === 'paid' ? 'success' : 'neutral'}
          onDismiss={() => {
            setOutcome(null);
            forgetOutcome();
          }}
        >
          {outcome === 'paid'
            ? added
              ? t('aiCredits.paidAdded', undefined, 'Thank you. The credits were added.')
              : t(
                  'aiCredits.paid',
                  undefined,
                  'Thank you. The credits show here once the payment is confirmed.',
                )
            : t('aiCredits.canceled', undefined, 'The payment was canceled. Nothing changed.')}
        </AlertMessage>
      )}
      {empty && (
        <AlertMessage
          tone="warning"
          title={t('aiCredits.empty.title', undefined, 'The AI credits are used up')}
        >
          {data.canManage
            ? t('aiCredits.empty.buyer', undefined, 'AI features stop until credits are added.')
            : t(
                'aiCredits.empty.other',
                undefined,
                'AI features stop until an owner or administrator adds credits.',
              )}
        </AlertMessage>
      )}
      {low && (
        <AlertMessage
          tone="warning"
          title={t('aiCredits.low.title', undefined, 'The AI credits are running low')}
        >
          {t(
            'aiCredits.low.text',
            undefined,
            'A fifth or less of the credits is left. Add credits so the AI features keep working.',
          )}
        </AlertMessage>
      )}
      <Summary data={data} low={low} empty={empty} t={t} />
      <Card size="sm">
        <CardContent>
          <BarChart
            title={t('aiCredits.usedPerDay', undefined, 'Credits used')}
            unit={t('aiCredits.perDay', undefined, 'per day')}
            locale={locale()}
            format={(value) => value.toLocaleString(locale(), { maximumFractionDigits: 1 })}
            points={data.usage.map((point) => ({
              key: point.day,
              label: new Intl.DateTimeFormat(locale(), {
                day: 'numeric',
                month: 'short',
                timeZone: 'UTC',
              }).format(new Date(`${point.day}T12:00:00Z`)),
              value: point.credits,
            }))}
          />
        </CardContent>
      </Card>
      {data.canManage && <Buy api={api} t={t} />}
      <Limits api={api} canManage={data.canManage} t={t} />
      <Entries entries={data.entries} t={t} />
    </div>
  );
}

/** The balance as the one large number with its bar, and under a line three figures. */
function Summary({
  data,
  low,
  empty,
  t,
}: {
  data: AiCreditOverview;
  low: boolean;
  empty: boolean;
  t: Translate;
}) {
  const left = wholeCredits(data.balance);
  const share =
    data.reference > 0 ? Math.min(1, Math.max(0, data.balance) / data.reference) : left > 0 ? 1 : 0;
  const days = daysLeft(data.balance, data.usage);
  const lasts =
    days === null
      ? '–'
      : days < 1
        ? t('aiCredits.lessThanDay', undefined, 'Less than a day')
        : days < 60
          ? t('aiCredits.days', { count: days }, `${days} days`)
          : days < 730
            ? t(
                'aiCredits.months',
                { count: Math.round(days / 30) },
                `${Math.round(days / 30)} months`,
              )
            : t('aiCredits.years', undefined, 'More than two years');
  const figure = (label: string, value: string) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
  const percent = Math.round(share * 100);
  return (
    <Card>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm text-muted-foreground">
            {t('aiCredits.balance', undefined, 'Balance')}
          </span>
          <span
            className={`text-4xl leading-none font-semibold tracking-tight tabular-nums ${empty ? 'text-destructive' : ''}`}
          >
            {number(left)}
          </span>
        </div>
        {data.reference > 0 && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Progress
              aria-label={t('aiCredits.balance', undefined, 'Balance')}
              value={percent}
              tone={empty ? 'danger' : low ? 'warning' : 'default'}
              className="h-2"
            />
            <div className="flex min-w-0 flex-wrap justify-between gap-x-4 text-xs text-muted-foreground">
              <span>{t('aiCredits.share', { percent }, `${percent} % left`)}</span>
              <span>
                {t(
                  'aiCredits.since',
                  { reference: number(wholeCredits(data.reference)) },
                  `of ${number(wholeCredits(data.reference))} after credits were last added`,
                )}
              </span>
            </div>
          </div>
        )}
        <dl className="grid grid-cols-3 gap-4 border-t-(length:--border-width) border-border/70 pt-4">
          {figure(
            t('aiCredits.usedToday', undefined, 'Used today'),
            number(wholeCredits(data.usedToday, true)),
          )}
          {figure(
            t('aiCredits.usedThisMonth', undefined, 'Used this month'),
            number(wholeCredits(data.usedThisMonth, true)),
          )}
          {figure(t('aiCredits.lasts', undefined, 'Lasts at this pace'), lasts)}
        </dl>
      </CardContent>
    </Card>
  );
}

/** The packs on sale; paying happens on the payment provider's page. */
function Buy({ api, t }: { api: AiCreditsBalance | undefined; t: Translate }) {
  const [packs, setPacks] = useState<CreditPacks | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (api) api.packs().then(setPacks, () => setFailed(true));
  }, [api]);
  if (failed) return null;
  if (!packs) return <Skeleton className="h-28 w-full rounded-card" />;
  const heading = (
    <h2 className="text-sm font-medium">{t('aiCredits.buy.title', undefined, 'Buy credits')}</h2>
  );
  if (!packs.available)
    return (
      <section className="flex flex-col gap-2">
        {heading}
        <p className="text-sm text-muted-foreground">
          {t(
            'aiCredits.buy.off',
            undefined,
            'Buying credits is not set up in this app yet. Whoever runs the app adds credits for now.',
          )}
        </p>
      </section>
    );
  const buy = async (pack: CreditPack) => {
    if (!api) return;
    setBusy(pack.id);
    setFailure(null);
    try {
      window.location.assign((await api.buy({ pack: pack.id })).url);
    } catch (error) {
      setFailure(
        isOperationError(error)
          ? error.message
          : t('aiCredits.buy.failed', undefined, 'That did not work. Try again.'),
      );
      setBusy(null);
    }
  };
  return (
    <section className="flex min-w-0 flex-col gap-3">
      {heading}
      {failure && (
        <AlertMessage tone="error" onDismiss={() => setFailure(null)}>
          {failure}
        </AlertMessage>
      )}
      <ul className="grid gap-3 sm:grid-cols-3">
        {packs.packs.map((pack) => {
          const price = packPrice(pack, locale());
          return (
            <li key={pack.id}>
              <Card size="sm">
                <CardContent className="flex min-w-0 flex-col gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-lg font-semibold tabular-nums">
                      {number(pack.credits)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t('aiCredits.buy.credits', undefined, 'credits')}
                    </span>
                  </div>
                  <Button variant="outline" disabled={busy !== null} onClick={() => void buy(pack)}>
                    <CardIcon aria-hidden="true" />
                    {busy === pack.id
                      ? t('aiCredits.buy.opening', undefined, 'Opening…')
                      : t('aiCredits.buy.pay', { price }, `Pay ${price}`)}
                  </Button>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">
        {t(
          'aiCredits.buy.secure',
          undefined,
          "You pay on the payment provider's secure page. The credits arrive once the payment is confirmed.",
        )}
      </p>
    </section>
  );
}

/** The default per person, then people and places with this month's use against their limits. */
function Limits({
  api,
  canManage,
  t,
}: {
  api: AiCreditsBalance | undefined;
  canManage: boolean;
  t: Translate;
}) {
  const [data, setData] = useState<CreditLimitsOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'people' | 'places'>('people');
  const [editing, setEditing] = useState<Target | null>(null);
  const load = useCallback(() => {
    if (api) api.limits().then(setData, () => setFailed(true));
  }, [api]);
  useEffect(() => load(), [load]);
  if (failed) return null;
  if (!data) return <Skeleton className="h-40 w-full rounded-card" />;
  const places = tab === 'places' && data.places.length > 0;
  const rows = places ? data.places : data.people;
  const scope: LimitScope = places ? 'place' : 'person';
  const limitText = (limit: number | null) =>
    limit === null ? t('aiCredits.limits.none', undefined, 'No limit') : number(limit);
  const nameOf = (row: CreditLimitRow) =>
    row.name || t('aiCredits.limits.formerMember', undefined, 'Former member');
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">
          {t('aiCredits.limits.title', undefined, 'Monthly limits')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'aiCredits.limits.intro',
            { date: day(data.renews) },
            `Ceilings on the organization's credits per calendar month. They renew on ${day(data.renews)}.`,
          )}
        </p>
      </div>
      <Card size="sm">
        <CardContent className="flex min-w-0 flex-row flex-wrap items-center justify-between gap-3">
          <span className="flex min-w-0 flex-col">
            <span className="text-sm">{t('aiCredits.limits.everyone', undefined, 'Everyone')}</span>
            <span className="text-xs text-muted-foreground">
              {data.person === null
                ? t('aiCredits.limits.none', undefined, 'No limit')
                : t(
                    'aiCredits.limits.perMonth',
                    { credits: number(data.person) },
                    `${number(data.person)} credits per month`,
                  )}
            </span>
          </span>
          {canManage && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setEditing({
                  scope: 'person-default',
                  id: '',
                  name: '',
                  limit: data.person,
                  own: true,
                })
              }
            >
              <Edit2Icon aria-hidden="true" />
              {t('aiCredits.limits.change', undefined, 'Change')}
            </Button>
          )}
        </CardContent>
      </Card>
      {data.places.length > 0 && (
        <Tabs value={tab} onValueChange={(value) => setTab(value as 'people' | 'places')}>
          <TabsList aria-label={t('aiCredits.limits.title', undefined, 'Monthly limits')}>
            <TabsTrigger value="people">
              {t('aiCredits.limits.people', undefined, 'People')}
            </TabsTrigger>
            <TabsTrigger value="places">{data.placeLabel}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {rows.length ? (
        <Card size="sm">
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {places ? data.placeLabel : t('aiCredits.limits.person', undefined, 'Person')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('aiCredits.limits.used', undefined, 'Used')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('aiCredits.limits.limit', undefined, 'Limit')}
                  </TableHead>
                  <TableHead>{t('aiCredits.limits.meter', undefined, 'This month')}</TableHead>
                  {canManage && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const share = shareOf(row);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="max-w-64 truncate">{nameOf(row)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {number(Math.ceil(row.used))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="flex flex-col">
                          <span>{limitText(row.limit)}</span>
                          {scope === 'person' && !row.own && row.limit !== null && (
                            <span className="text-xs text-muted-foreground">
                              {t('aiCredits.limits.fromDefault', undefined, 'as everyone')}
                            </span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        {share === null ? (
                          <span className="text-muted-foreground">–</span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <Progress
                              aria-label={t(
                                'aiCredits.limits.meterOf',
                                { name: nameOf(row) },
                                `${nameOf(row)}: used this month`,
                              )}
                              value={Math.round(share * 100)}
                              tone={tone(share)}
                              className="h-1.5 w-24"
                            />
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {Math.round(share * 100)} %
                            </span>
                          </span>
                        )}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setEditing({
                                scope,
                                id: row.id,
                                name: nameOf(row),
                                limit: row.limit,
                                own: row.own,
                              })
                            }
                          >
                            <Edit2Icon aria-hidden="true" />
                            {t('aiCredits.limits.change', undefined, 'Change')}
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('aiCredits.limits.nobody', undefined, 'Nobody to show yet.')}
        </p>
      )}
      <LimitPanel
        api={api}
        target={editing}
        everyone={data.person}
        noun={data.placeNoun}
        t={t}
        onClose={() => setEditing(null)}
        onSaved={load}
      />
    </section>
  );
}

/** One limit in the side panel: as everyone (people only), an own number, or no limit. */
function LimitPanel({
  api,
  target,
  everyone,
  noun,
  t,
  onClose,
  onSaved,
}: {
  api: AiCreditsBalance | undefined;
  target: Target | null;
  everyone: number | null;
  noun: string;
  t: Translate;
  onClose(): void;
  onSaved(): void;
}) {
  const id = useId();
  const [mode, setMode] = useState<Mode>('none');
  const [credits, setCredits] = useState('500');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (!target) return;
    setMode(
      target.scope === 'person' && !target.own ? 'default' : target.limit === null ? 'none' : 'own',
    );
    setCredits(String(target.limit ?? everyone ?? 500));
    setFailure(null);
  }, [target, everyone]);
  const modes: Mode[] = target?.scope === 'person' ? ['default', 'own', 'none'] : ['own', 'none'];
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target || busy || !api) return;
    const amount = Number(credits);
    if (mode === 'own' && !(Number.isInteger(amount) && amount >= 0 && amount <= 2_000_000_000)) {
      setFailure(t('aiCredits.limits.whole', undefined, 'A limit is a whole number of credits.'));
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await api.limit({
        scope: target.scope,
        ...(target.scope === 'person-default' ? {} : { target: target.id }),
        credits: mode === 'own' ? amount : mode === 'none' ? null : 'default',
      });
      onSaved();
      onClose();
    } catch (error) {
      setFailure(
        isOperationError(error)
          ? error.message
          : t('aiCredits.limits.failed', undefined, 'The limit was not saved.'),
      );
    } finally {
      setBusy(false);
    }
  };
  const label = (value: Mode) =>
    value === 'default'
      ? t(
          'aiCredits.limits.asEveryone',
          undefined,
          `As everyone (${everyone === null ? t('aiCredits.limits.none', undefined, 'No limit') : number(everyone)})`,
        )
      : value === 'own'
        ? t('aiCredits.limits.own', undefined, 'Own limit')
        : t('aiCredits.limits.none', undefined, 'No limit');
  return (
    <SidePanel
      open={!!target}
      onOpenChange={(open: boolean) => {
        if (!open && !busy) onClose();
      }}
      lockOutside={busy}
      title={
        target?.scope === 'person-default'
          ? t('aiCredits.limits.editEveryone', undefined, 'Limit for everyone')
          : t(
              'aiCredits.limits.editFor',
              { name: target?.name ?? '' },
              `Limit for ${target?.name ?? ''}`,
            )
      }
      description={
        target?.scope === 'place'
          ? t(
              'aiCredits.limits.placeText',
              { noun },
              `Whole credits per calendar month, for everything done in this ${noun}.`,
            )
          : t(
              'aiCredits.limits.personText',
              undefined,
              "Whole credits per calendar month. A person's limit counts everywhere in the organization.",
            )
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t('aiCredits.cancel', undefined, 'Cancel')}
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={busy}>
            <FloppyIcon aria-hidden="true" />
            {busy
              ? t('aiCredits.limits.saving', undefined, 'Saving…')
              : t('aiCredits.save', undefined, 'Save')}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={submit}
        noValidate
        aria-busy={busy || undefined}
        className="flex min-w-0 flex-col gap-5"
      >
        {failure && (
          <AlertMessage tone="error" onDismiss={() => setFailure(null)}>
            {failure}
          </AlertMessage>
        )}
        <Field>
          <FieldLabel id={`${id}-mode`}>
            {t('aiCredits.limits.limit', undefined, 'Limit')}
          </FieldLabel>
          <Segmented<Mode>
            labelledBy={`${id}-mode`}
            value={mode}
            disabled={busy}
            onChange={setMode}
            options={modes.map((value) => ({ value, label: label(value) }))}
          />
        </Field>
        {mode === 'own' && (
          <Field>
            <FieldLabel htmlFor={`${id}-credits`}>
              {t('aiCredits.limits.credits', undefined, 'Credits per month')}
            </FieldLabel>
            <Input
              id={`${id}-credits`}
              type="number"
              inputMode="numeric"
              min={0}
              step={100}
              value={credits}
              disabled={busy}
              onChange={(event) => setCredits(event.target.value)}
            />
          </Field>
        )}
      </form>
    </SidePanel>
  );
}

/** The credits added or corrected, newest first. */
function Entries({ entries, t }: { entries: readonly AiCreditEntry[]; t: Translate }) {
  const kinds: Record<AiCreditEntry['kind'], string> = {
    grant: t('aiCredits.kinds.grant', undefined, 'Given'),
    purchase: t('aiCredits.kinds.purchase', undefined, 'Bought'),
    adjustment: t('aiCredits.kinds.adjustment', undefined, 'Corrected'),
  };
  const signed = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString(locale(), { maximumFractionDigits: 2 })}`;
  const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-sm font-medium">{t('aiCredits.added', undefined, 'Credits added')}</h2>
      {entries.length ? (
        <Card size="sm">
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('aiCredits.what', undefined, 'What')}</TableHead>
                  <TableHead className="text-right">
                    {t('aiCredits.credits', undefined, 'Credits')}
                  </TableHead>
                  <TableHead>{t('aiCredits.by', undefined, 'By')}</TableHead>
                  <TableHead>{t('aiCredits.when', undefined, 'When')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="max-w-64">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{kinds[entry.kind]}</span>
                        {entry.note && (
                          <span className="truncate text-xs text-muted-foreground">
                            {entry.note}
                          </span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {signed(entry.credits)}
                    </TableCell>
                    <TableCell className="max-w-48 truncate">
                      {entry.actor
                        ? entry.actor.name ||
                          t('aiCredits.formerMember', undefined, 'Former member')
                        : t('aiCredits.app', undefined, 'The app')}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <time dateTime={entry.createdAt}>
                        {when.format(new Date(entry.createdAt))}
                      </time>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('aiCredits.noneAdded', undefined, 'No credits were added yet.')}
        </p>
      )}
    </section>
  );
}

/** For someone who does not see the organization's credits: their own use this month. */
function OwnMeter({ api }: { api: AiCreditsBalance | undefined }) {
  const t = useTranslation();
  const [meter, setMeter] = useState<CreditMeter | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (api) api.meter().then(setMeter, () => setFailed(true));
  }, [api]);
  if (failed)
    return (
      <AlertMessage
        tone="error"
        title={t('aiCredits.meter.failed', undefined, 'Your AI credits could not be loaded.')}
      />
    );
  if (!meter) return <Skeleton className="h-28 w-full rounded-card" aria-busy="true" />;
  const limit = meter.person.limit;
  const used =
    limit === null
      ? Math.min(1, Math.max(0, 1 - meter.organization.left))
      : limit <= 0
        ? 1
        : Math.min(1, meter.person.used / limit);
  const percent = Math.round(used * 100);
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CoinsIcon />
        </EmptyMedia>
        <EmptyTitle>
          {t('aiCredits.meter.title', undefined, 'Your AI credits this month')}
        </EmptyTitle>
        <EmptyDescription>
          {limit === null
            ? t(
                'aiCredits.meter.share',
                { percent: 100 - percent },
                `${100 - percent} % of the organization's credits are left.`,
              )
            : t(
                'aiCredits.meter.limit',
                {
                  used: number(Math.ceil(meter.person.used)),
                  limit: number(limit),
                  date: day(meter.renews),
                },
                `${number(Math.ceil(meter.person.used))} of ${number(limit)} credits used. They renew on ${day(meter.renews)}.`,
              )}
        </EmptyDescription>
      </EmptyHeader>
      <Progress
        aria-label={t('aiCredits.meter.title', undefined, 'Your AI credits this month')}
        value={percent}
        tone={tone(used)}
        className="h-2 w-full max-w-sm"
      />
    </Empty>
  );
}
