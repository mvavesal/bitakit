import {
  defineContract,
  expandContributions,
  serviceKey,
  type DiscoveredFile,
} from '@bitakit/core';
import type { PlanView } from '@bitakit/plans';
import type { BillingStore } from './server/services/store.js';

// Billing: what an organization pays for, through a payment provider's hosted pages. The plan an
// organization pays for comes from the provider's signed notifications, never from the browser.
// This entry is browser-safe: the provider contract, the shapes the screens read, the file kind.

export type Interval = 'month' | 'year';
export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'unpaid'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'paused';
/** A subscription keeps its plan while it runs, on trial, or while the provider retries a failed payment. */
export const payingStatuses: readonly SubscriptionStatus[] = ['active', 'trialing', 'past_due'];
/** A subscription that still exists: no second one starts beside it. */
export const liveStatuses: readonly SubscriptionStatus[] = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'paused',
];

/** A price as the provider has it: amount in the currency's smallest unit (cents). */
export type ProviderPrice = { amount: number; currency: string; interval: Interval | null };
/** A subscription as the provider has it now. */
export type ProviderSubscription = {
  id: string;
  customer: string;
  /** From the subscription itself; null when it does not say (billing then asks its customers). */
  organizationId: string | null;
  /** The plan named when it started; billing prefers the plan its price belongs to. */
  plan: string | null;
  status: SubscriptionStatus;
  price: string;
  interval: Interval | null;
  /** When the paid time runs out. */
  periodEnd: Date | null;
  /** Ends then instead of renewing. */
  cancelAtPeriodEnd: boolean;
};
/** A payment for something bought once, paid in full. */
export type ProviderPayment = {
  id: string;
  customer: string;
  organizationId: string;
  userId: string;
  item: string;
  quantity: number;
  amount: number;
  currency: string;
};
/** What a signed notification says, read by the provider. */
export type BillingNotification =
  | { kind: 'subscription'; subscription: ProviderSubscription }
  | { kind: 'payment'; payment: ProviderPayment }
  | { kind: 'other' };
type Pages = { successUrl: string; cancelUrl: string };

/**
 * A payment provider, as billing uses it: hosted pages to pay and to manage, the prices, and its
 * signed notifications. One package provides it (`@bitakit/billing-stripe`); billing keeps the
 * records and decides the plan. (No method is called `subscribe`: BitaKit takes a service with one
 * for a store it observes.)
 */
/**
 * A method that fails throws. When the provider refused the request itself (a mistake in the
 * payment setup, not an outage), its error carries `refused: true`: billing then tells the person
 * that trying again will not help (`BILLING_REFUSED`) instead of "try again in a moment".
 */
export type BillingProvider = {
  /** Stored with every record: `stripe`. */
  readonly id: string;
  /** Whether its keys are set. Without them billing shows the plan only. */
  ready(): boolean;
  /** The organization as a customer. Called once per organization. */
  createCustomer(input: {
    organizationId: string;
    email?: string;
    name?: string;
  }): Promise<{ customer: string }>;
  /** The hosted page to subscribe to one price. */
  subscriptionPage(
    input: Pages & {
      customer: string;
      organizationId: string;
      userId: string;
      plan: string;
      price: string;
    },
  ): Promise<{ url: string }>;
  /** The hosted page to pay once for an item. */
  paymentPage(
    input: Pages & {
      customer: string;
      organizationId: string;
      userId: string;
      item: string;
      name: string;
      amount: number;
      currency: string;
      quantity: number;
    },
  ): Promise<{ url: string }>;
  /** The customer's own billing page: card, invoices, cancelling, changing the plan. */
  portalPage(input: { customer: string; returnUrl: string }): Promise<{ url: string }>;
  /**
   * The page to switch the running subscription to another price: the person sees the price
   * difference and confirms there; the change arrives as a notification. Without it billing opens
   * `portalPage`.
   */
  planChangePage?(input: {
    customer: string;
    subscription: string;
    price: string;
    returnUrl: string;
  }): Promise<{ url: string }>;
  /**
   * A checkout read back from the provider when the person returns with its `session` (the
   * provider puts it into the success address), so the plan or the purchase is there before the
   * notification arrives. Null when the provider does not know it or it is not paid.
   */
  confirmation?(session: string): Promise<BillingNotification | null>;
  /** The prices as the provider has them; an unknown or inactive one is left out. */
  prices(ids: readonly string[]): Promise<Record<string, ProviderPrice>>;
  /**
   * A notification the provider signed, read and brought up to date (a subscription is asked for
   * again, so the order notifications arrive in never matters). Null when the signature fails.
   */
  notification(input: {
    body: string;
    headers: Readonly<Record<string, string>>;
  }): Promise<BillingNotification | null>;
};
/** The payment provider: `await getService(services, billingProvider)`. */
export const billingProvider = defineContract('billing-provider').of<BillingProvider>();
/** The records, on the server: `getService(services, billingStore).purchases(organizationId)`. */
export const billingStore = serviceKey<BillingStore>('billing.store');

/** The system caller the provider's notifications run as (`billingWebhook` in `@bitakit/billing/webhook`). */
export const billingCaller = 'billing.webhook';
/** Who may see the plan and billing, and who may pay or change it. */
export const readBilling = { billing: ['read'] } as const;
export const manageBilling = { billing: ['manage'] } as const;

/** Something an organization buys once: `server/contributions/billing-items/<name>.ts`. */
export type BillingItemDefinition = {
  /** As the payment page and the receipt name it: "500 AI credits". */
  name: string;
  /** The price of one, in the currency's smallest unit (cents). */
  amount: number;
  /** Three letters: `eur`, `usd`. */
  currency: string;
  /** The most one purchase holds. Default 1. */
  max?: number;
};
export const defineBillingItem = (item: BillingItemDefinition): BillingItemDefinition => item;
export const isBillingItem = (value: unknown): value is BillingItemDefinition =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as { name?: unknown }).name === 'string' &&
  typeof (value as { amount?: unknown }).amount === 'number' &&
  typeof (value as { currency?: unknown }).currency === 'string';
export type DiscoveredBillingItem = {
  id: string;
  plugin: string;
  definition: BillingItemDefinition;
};
/** An item's id is `<plugin>.<file name>`: purchases keep it. */
export function discoverBillingItems(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredBillingItem[] {
  return expandContributions(files, isBillingItem).map(({ value, path }) => ({
    id: `${module}.${path.join('-')}`,
    plugin: module,
    definition: value as BillingItemDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'billing-items': DiscoveredBillingItem;
  }
}

type PlanWords = {
  id: string;
  name: string;
  summary: string;
  /** The same words in German; left out = the English ones. */
  de?: { name?: string; summary?: string };
  /** What the plan sets, with each feature's label. */
  features: PlanView['features'];
};
/** A plan as the settings page offers it, with its prices as the provider has them. */
export type BillingOffer = PlanWords & {
  /** Where to ask about it (an email or https address); a plan without prices is asked for there. */
  contact: string;
  /** The plan every organization has without paying. */
  free: boolean;
  prices: Partial<Record<Interval, { amount: number; currency: string }>>;
};
/** The organization's plan and billing, as the person asking may see it (operation `billing.state`). */
export type BillingState = {
  /** Payments are set up: a provider with its keys. */
  ready: boolean;
  /** Whether this person may pay or change it. */
  canManage: boolean;
  /** The plan in force; null while the app defines no plans. */
  plan: (PlanWords & { isDefault: boolean }) | null;
  subscription: {
    status: SubscriptionStatus;
    plan: string;
    interval: Interval | null;
    periodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  /** The organization is a customer: its billing page at the provider can open. */
  customer: boolean;
  /** The plans to choose from; empty when payments are not set up. */
  offers: BillingOffer[];
  /** Said when the prices could not be read just now. */
  problem?: string;
};

/** An amount in the currency's smallest unit as people read it: 1900 eur → "€19". */
export function formatMoney(amount: number, currency: string, locale?: string): string {
  const code = currency.toUpperCase();
  const digits =
    new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const value = amount / 10 ** digits;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: Number.isInteger(value) ? 0 : digits,
  }).format(value);
}
