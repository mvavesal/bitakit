'use client';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { isOperationError } from '@bitakit/core';
import { useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldGroup,
  FieldLegend,
  FieldSet,
  Segmented,
  Skeleton,
  StatusChip,
  type StatusTone,
} from '@bitakit/ui/components';
import ArrowUpIcon from 'reicon-react/icons/ArrowUp';
import CardIcon from 'reicon-react/icons/Card';
import CardEditIcon from 'reicon-react/icons/CardEdit';
import ExportIcon from 'reicon-react/icons/Export';
import MailboxIcon from 'reicon-react/icons/Mailbox';
import {
  formatMoney,
  payingStatuses,
  type BillingOffer,
  type BillingState,
  type Interval,
} from '../../index.js';
import type { BillingAccount } from '../../services/account.js';

// Settings › Organization › Plan and billing. The plan in force, what it costs, and the way to the
// payment provider's own pages: paying, switching the plan, the card, invoices and cancelling all
// happen there. The plan changes when the provider confirms, never on the browser's word: back
// from paying, the server reads the checkout from the provider itself.

type Subscription = NonNullable<BillingState['subscription']>;
type Words = { name: string; summary: string; de?: { name?: string; summary?: string } };
type Outcome = 'done' | 'paid' | 'changed' | 'canceled' | null;

const outcomeOf = (): Outcome => {
  const value = new URLSearchParams(window.location.search).get('billing');
  return value === 'done' || value === 'paid' || value === 'changed' || value === 'canceled'
    ? value
    : null;
};
/** The provider's checkout the person came back from (`?session=…`), when it named one. */
const sessionOf = () => new URLSearchParams(window.location.search).get('session') ?? '';
/** Takes `?billing=…` out of the address once its message is gone. */
const forgetOutcome = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('billing');
  url.searchParams.delete('session');
  window.history.replaceState(window.history.state, '', url);
};
const contactAddress = (contact: string) =>
  contact.includes('@') && !contact.startsWith('http') ? `mailto:${contact}` : contact;

export default function BillingSettingsPage() {
  const t = useTranslation();
  const account = useService('billing.account') as BillingAccount | undefined;
  const [state, setState] = useState<BillingState | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ forbidden: boolean; message: string } | null>(
    null,
  );
  const [interval, setInterval] = useState<Interval>('month');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const load = useCallback(async () => {
    if (!account) return;
    setLoadFailure(null);
    try {
      setState(await account.state());
    } catch (error) {
      setLoadFailure({
        forbidden: isOperationError(error) && error.code === 'FORBIDDEN',
        message: isOperationError(error) ? error.message : '',
      });
    }
  }, [account]);
  useEffect(() => {
    const found = outcomeOf();
    const session = sessionOf();
    setOutcome(found);
    // Back from paying: the checkout is read from the provider first, so the plan is there at once.
    if (account && session && (found === 'done' || found === 'paid'))
      void account
        .confirm({ session })
        .catch(() => undefined)
        .finally(() => void load());
    else void load();
  }, [load, account]);

  // The prices start at the period the organization pays by.
  const paidInterval = state?.subscription?.interval;
  useEffect(() => {
    if (paidInterval) setInterval(paidInterval);
  }, [paidInterval]);

  // Back from paying or switching: the plan follows the provider's notification, so ask again for
  // a while (a switch is asked for a few times only: the new plan cannot be told apart from here).
  const status = state?.subscription?.status;
  useEffect(() => {
    const waiting =
      outcome === 'changed' || (outcome === 'done' && !(status && payingStatuses.includes(status)));
    if (!waiting || !account) return;
    let tries = 0;
    let stopped = false;
    const timer = window.setInterval(() => {
      tries += 1;
      if (tries >= (outcome === 'changed' ? 5 : 15)) window.clearInterval(timer);
      account
        .state()
        .then((next) => !stopped && setState(next))
        .catch(() => undefined);
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [outcome, account, status]);

  /** Opens one of the provider's pages; the button keeps working until the page leaves. */
  const open = async (key: string, work: () => Promise<{ url: string }>) => {
    setBusy(key);
    setFailure(null);
    try {
      window.location.assign((await work()).url);
    } catch (error) {
      setFailure(
        isOperationError(error)
          ? error.message
          : t('billing.failed', undefined, 'That did not work. Try again.'),
      );
      setBusy(null);
    }
  };

  if (loadFailure?.forbidden)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CardIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t('billing.title', undefined, 'Plan and billing')}</EmptyTitle>
          <EmptyDescription>
            {t(
              'billing.forbidden',
              undefined,
              'Only the people who look after billing see the plan and its payments.',
            )}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  if (loadFailure)
    return (
      <AlertMessage
        tone="error"
        title={t('billing.loadFailed', undefined, 'Plan and billing could not be loaded.')}
        action={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {t('billing.tryAgain', undefined, 'Try again')}
          </Button>
        }
      >
        {loadFailure.message}
      </AlertMessage>
    );
  if (!state)
    return (
      <FieldGroup aria-busy="true">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-52 w-full" />
      </FieldGroup>
    );
  if (!state.plan)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CardIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t('billing.noPlans', undefined, 'No plans')}</EmptyTitle>
          <EmptyDescription>
            {t('billing.noPlansText', undefined, 'This app has no plans to choose from.')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  const language = document.documentElement.lang || 'en';
  const words = (plan: Words) =>
    language.startsWith('de') && plan.de
      ? { name: plan.de.name ?? plan.name, summary: plan.de.summary ?? plan.summary }
      : { name: plan.name, summary: plan.summary };
  const day = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(iso)) : '';
  const money = (price: { amount: number; currency: string }, per: Interval) => {
    const amount = formatMoney(price.amount, price.currency, language);
    return per === 'year'
      ? t('billing.perYear', { amount }, `${amount} / year`)
      : t('billing.perMonth', { amount }, `${amount} / month`);
  };
  const subscription = state.subscription;
  const current = words(state.plan);
  const chip = subscription ? statusChip(subscription, t) : null;
  const line = subscription ? statusLine(subscription, day(subscription.periodEnd), t) : '';
  const yearly = state.offers.some((offer) => offer.prices.year);
  const monthly = state.offers.some((offer) => offer.prices.month);
  const shown: Interval = yearly && (!monthly || interval === 'year') ? 'year' : 'month';
  const manage =
    state.ready && state.canManage && state.customer ? (
      <Button
        variant="outline"
        disabled={busy !== null}
        onClick={() => void open('portal', () => account!.portal())}
      >
        <CardEditIcon aria-hidden="true" />
        {busy === 'portal'
          ? t('billing.opening', undefined, 'Opening…')
          : t('billing.manage', undefined, 'Manage billing')}
      </Button>
    ) : null;

  const offerAction = (offer: BillingOffer): ReactNode => {
    if (!state.canManage) return null;
    const label = (text: string) =>
      busy === offer.id ? t('billing.opening', undefined, 'Opening…') : text;
    // The plan in force: only its other period, when it is sold that way.
    if (offer.id === state.plan?.id)
      return subscription?.interval && subscription.interval !== shown && offer.prices[shown] ? (
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() =>
            void open(offer.id, () => account!.change({ plan: offer.id, interval: shown }))
          }
        >
          <ExportIcon aria-hidden="true" />
          {label(
            shown === 'year'
              ? t('billing.payYearly', undefined, 'Pay yearly')
              : t('billing.payMonthly', undefined, 'Pay monthly'),
          )}
        </Button>
      ) : null;
    // A plan sold on request only is asked for, whatever the organization pays for now.
    if (offer.contact && !offer.prices.month && !offer.prices.year)
      return (
        <Button variant="outline" asChild>
          <a href={contactAddress(offer.contact)}>
            <MailboxIcon aria-hidden="true" />
            {t('billing.contact', undefined, 'Contact us')}
          </a>
        </Button>
      );
    // Subscribed: another paid plan is switched to on the provider's confirm page (with the price
    // difference); the free plan is reached by cancelling there.
    if (subscription) {
      if (!state.customer) return null;
      const other: Interval = shown === 'year' ? 'month' : 'year';
      const period = offer.prices[shown] ? shown : offer.prices[other] ? other : null;
      return (
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() =>
            void open(offer.id, () =>
              period ? account!.change({ plan: offer.id, interval: period }) : account!.portal(),
            )
          }
        >
          <ExportIcon aria-hidden="true" />
          {label(t('billing.change', undefined, 'Change plan'))}
        </Button>
      );
    }
    if (offer.free) return null;
    if (offer.prices[shown])
      return (
        <Button
          disabled={busy !== null}
          onClick={() =>
            void open(offer.id, () => account!.checkout({ plan: offer.id, interval: shown }))
          }
        >
          <ArrowUpIcon aria-hidden="true" />
          {label(
            state.plan?.isDefault
              ? t('billing.upgrade', undefined, 'Upgrade')
              : t('billing.choose', undefined, 'Choose plan'),
          )}
        </Button>
      );
    return null;
  };
  const priceOf = (offer: BillingOffer) => {
    if (offer.free) return t('billing.free', undefined, 'Free');
    const price = offer.prices[shown];
    if (price) return money(price, shown);
    const other: Interval = shown === 'year' ? 'month' : 'year';
    if (offer.prices[other]) return money(offer.prices[other]!, other);
    return offer.contact ? t('billing.onRequest', undefined, 'On request') : '';
  };

  return (
    <FieldGroup>
      {outcome && (
        <AlertMessage
          tone={outcome === 'canceled' ? 'neutral' : 'success'}
          onDismiss={() => {
            setOutcome(null);
            forgetOutcome();
          }}
        >
          {outcome === 'canceled'
            ? t('billing.canceled', undefined, 'The payment was canceled. Nothing changed.')
            : outcome === 'changed'
              ? t(
                  'billing.changed',
                  undefined,
                  'Thank you. The plan shows here once the payment provider confirms the change.',
                )
              : outcome === 'paid'
                ? t(
                    'billing.paid',
                    undefined,
                    'Thank you. The purchase shows here once the payment is confirmed.',
                  )
                : status && payingStatuses.includes(status)
                  ? t('billing.active', undefined, 'Thank you. The new plan is active.')
                  : t(
                      'billing.waiting',
                      undefined,
                      'Thank you. The plan changes as soon as the payment is confirmed.',
                    )}
        </AlertMessage>
      )}
      {failure && (
        <AlertMessage tone="error" onDismiss={() => setFailure(null)}>
          {failure}
        </AlertMessage>
      )}
      <FieldSet>
        <FieldLegend>{t('billing.current', undefined, 'Current plan')}</FieldLegend>
        <Card>
          <CardHeader>
            <CardTitle>{current.name}</CardTitle>
            {current.summary && <CardDescription>{current.summary}</CardDescription>}
            {chip && (
              <CardAction>
                <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
              </CardAction>
            )}
          </CardHeader>
          {(line || state.plan.features.length > 0) && (
            <CardContent>
              <CardDescription>
                {line && <p>{line}</p>}
                <Features features={state.plan.features} language={language} t={t} />
              </CardDescription>
            </CardContent>
          )}
          {manage && <CardFooter className="justify-end">{manage}</CardFooter>}
        </Card>
      </FieldSet>
      {state.problem && <AlertMessage tone="warning">{state.problem}</AlertMessage>}
      {state.offers.length > 1 && (
        <FieldSet>
          <FieldLegend>{t('billing.plans', undefined, 'Plans')}</FieldLegend>
          {yearly && monthly && (
            <Segmented
              label={t('billing.period', undefined, 'Billing period')}
              value={shown}
              options={[
                { value: 'month', label: t('billing.monthly', undefined, 'Monthly') },
                { value: 'year', label: t('billing.yearly', undefined, 'Yearly') },
              ]}
              onChange={(value) => setInterval(value === 'year' ? 'year' : 'month')}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {state.offers.map((offer) => {
              const named = words(offer);
              const action = offerAction(offer);
              return (
                <Card key={offer.id} size="sm">
                  <CardHeader>
                    <CardTitle>{named.name}</CardTitle>
                    {named.summary && <CardDescription>{named.summary}</CardDescription>}
                    {offer.id === state.plan?.id && (
                      <CardAction>
                        <StatusChip tone="success">
                          {t('billing.yours', undefined, 'Your plan')}
                        </StatusChip>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent>
                    <CardTitle>{priceOf(offer)}</CardTitle>
                    <CardDescription>
                      <Features features={offer.features} language={language} t={t} />
                    </CardDescription>
                  </CardContent>
                  {action && <CardFooter className="justify-end">{action}</CardFooter>}
                </Card>
              );
            })}
          </div>
          {!state.canManage && (
            <CardDescription>
              {t(
                'billing.askOwner',
                undefined,
                'Only the people who manage billing can change the plan.',
              )}
            </CardDescription>
          )}
        </FieldSet>
      )}
    </FieldGroup>
  );
}

type Translate = ReturnType<typeof useTranslation>;
function Features({
  features,
  language,
  t,
}: {
  features: BillingOffer['features'];
  language: string;
  t: Translate;
}) {
  const shown = features.filter((feature) => feature.value !== false);
  // A number in the reader's language: "AI credits: 10,000", never "10000".
  const value = (raw: unknown) =>
    typeof raw === 'number' ? new Intl.NumberFormat(language).format(raw) : String(raw);
  if (!shown.length) return null;
  return (
    <ul className="grid gap-1">
      {shown.map((feature) => (
        <li key={feature.id}>
          {feature.kind === 'boolean'
            ? feature.label
            : `${feature.label}: ${
                feature.unlimited
                  ? t('billing.unlimited', undefined, 'unlimited')
                  : value(feature.value)
              }`}
        </li>
      ))}
    </ul>
  );
}
function statusChip(subscription: Subscription, t: Translate): { tone: StatusTone; label: string } {
  switch (subscription.status) {
    case 'trialing':
      return { tone: 'info', label: t('billing.trial', undefined, 'Trial') };
    case 'past_due':
      return { tone: 'warning', label: t('billing.pastDue', undefined, 'Payment failed') };
    case 'unpaid':
      return { tone: 'error', label: t('billing.unpaid', undefined, 'Unpaid') };
    case 'paused':
      return { tone: 'neutral', label: t('billing.paused', undefined, 'Paused') };
    default:
      return subscription.cancelAtPeriodEnd
        ? { tone: 'neutral', label: t('billing.ending', undefined, 'Ending') }
        : { tone: 'success', label: t('billing.activeChip', undefined, 'Active') };
  }
}
function statusLine(subscription: Subscription, date: string, t: Translate): string {
  switch (subscription.status) {
    case 'past_due':
      return t(
        'billing.pastDueText',
        undefined,
        'The last payment failed. Update the card under Manage billing; the plan stays while the payment is tried again.',
      );
    case 'unpaid':
      return t(
        'billing.unpaidText',
        undefined,
        'A payment is open. The plan is paused until it is paid.',
      );
    case 'paused':
      return t('billing.pausedText', undefined, 'The subscription is paused.');
    case 'trialing':
      return date ? t('billing.trialText', { date }, `Trial until ${date}.`) : '';
    default:
      if (!date) return '';
      return subscription.cancelAtPeriodEnd
        ? t('billing.endsText', { date }, `Ends on ${date}. It does not renew.`)
        : subscription.interval === 'year'
          ? t('billing.renewsYearly', { date }, `Renews yearly, next on ${date}.`)
          : t('billing.renewsMonthly', { date }, `Renews monthly, next on ${date}.`);
  }
}
