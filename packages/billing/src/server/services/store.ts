import { findService, getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { plans as plansKey, type PlanDefinition, type PlanSet } from '@bitakit/plans';
import {
  billingProvider,
  liveStatuses,
  manageBilling,
  payingStatuses,
  type BillingItemDefinition,
  type BillingOffer,
  type BillingProvider,
  type BillingState,
  type Interval,
  type ProviderPayment,
  type ProviderPrice,
  type ProviderSubscription,
  type SubscriptionStatus,
} from '../../index.js';

// The records of what organizations pay for, and the plan that follows from them. A request reads
// and writes its own organization's rows (`@@owner` in the model file). The provider's signed
// notifications act on their own (`trusted`) and name the organization themselves.

type Customer = { id: string; ownerId: string; provider: string; customer: string };
type Subscription = {
  id: string;
  ownerId: string;
  provider: string;
  subscription: string;
  customer: string;
  plan: string;
  price: string;
  interval: string;
  status: string;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: Date;
};
type Purchase = {
  id: string;
  ownerId: string;
  provider: string;
  reference: string;
  item: string;
  quantity: number;
  amount: number;
  currency: string;
  buyerId: string;
  createdAt: Date;
};
type Table<T> = {
  findFirst(args: object): Promise<T | null>;
  findMany(args: object): Promise<T[]>;
  create(args: { data: object }): Promise<T>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = {
  billingCustomer: Table<Customer>;
  billingSubscription: Table<Subscription>;
  billingPurchase: Table<Purchase>;
};

/** Something an organization bought, as billing recorded it. */
export type BillingPurchaseRecord = {
  id: string;
  organizationId: string;
  provider: string;
  /** The provider's id of the payment. */
  reference: string;
  item: string;
  quantity: number;
  amount: number;
  currency: string;
  /** Who paid; empty when the provider did not say. */
  buyerId: string;
  createdAt: Date;
};
/**
 * Reacts to a purchase when it is recorded. It may be called more than once for one purchase (when
 * a listener failed, the record is taken back and the provider sends again, so the record's `id`
 * changes): key what it does by `purchase.provider` and `purchase.reference`, which stay.
 */
export type PurchaseListener = (purchase: BillingPurchaseRecord) => void | Promise<void>;

export type BillingErrorReason =
  | 'BILLING_OFF'
  | 'BILLING_NO_PRICE'
  | 'BILLING_ALREADY_SUBSCRIBED'
  | 'BILLING_NO_SUBSCRIPTION'
  | 'BILLING_SAME_PLAN'
  | 'BILLING_NO_CUSTOMER'
  | 'BILLING_UNKNOWN_ITEM'
  | 'BILLING_PROVIDER'
  | 'BILLING_REFUSED'
  | 'BILLING_SIGNATURE'
  | 'BILLING_NO_ADDRESS';
const refuse = (
  code: 'BAD_REQUEST' | 'CONFLICT' | 'NOT_FOUND' | 'SERVICE_UNAVAILABLE',
  reason: BillingErrorReason,
  message: string,
) => new OperationError(code, message, { reason });

const record = (row: Purchase): BillingPurchaseRecord => ({
  id: row.id,
  organizationId: row.ownerId,
  provider: row.provider,
  reference: row.reference,
  item: row.item,
  quantity: row.quantity,
  amount: row.amount,
  currency: row.currency,
  buyerId: row.buyerId,
  createdAt: row.createdAt,
});
const statusOf = (value: string): SubscriptionStatus =>
  ([...liveStatuses, 'canceled', 'incomplete', 'incomplete_expired'] as string[]).includes(value)
    ? (value as SubscriptionStatus)
    : 'incomplete';
/** The plan a price belongs to (the plan set allows each price in one plan only). */
const planOfPrice = (set: PlanSet | null, price: string): PlanDefinition | undefined =>
  price
    ? set?.plans.find((plan) => plan.prices?.month === price || plan.prices?.year === price)
    : undefined;
const priceTime = 10 * 60_000;

function create({ services, config }: ServerServiceContext) {
  const plans = () => getService(services, plansKey);
  const trusted = () => getService(services, database).trusted as unknown as Db;
  const mine = (ctx: RequestContext) => getService(services, database).as(ctx) as unknown as Db;
  const organizationOf = (ctx: RequestContext) => {
    const id = ctx.organization?.id;
    if (!id) throw new OperationError('FORBIDDEN', 'Choose an organization first.');
    return id;
  };
  /** The provider, when one is installed and its keys are set. */
  const provider = (): BillingProvider | null => {
    const found = findService(services, billingProvider);
    return found?.ready() ? found : null;
  };
  const needProvider = () => {
    const found = provider();
    if (!found) throw refuse('CONFLICT', 'BILLING_OFF', 'Payments are not set up in this app.');
    return found;
  };
  /** A call to the provider; its failure is said plainly, its details stay in the server log. */
  const ask = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof OperationError) throw error;
      console.error(`[billing] The payment provider failed: ${(error as Error).message}`);
      // The provider refused the request itself (`refused: true` on its error): a mistake in the
      // payment setup. Asking again gets the same answer, so nobody is told to try again.
      if ((error as { refused?: unknown } | null)?.refused === true)
        throw refuse(
          'CONFLICT',
          'BILLING_REFUSED',
          'The payment provider refused this request, so paying is not possible right now. Trying again will not help. Please tell support.',
        );
      throw refuse(
        'SERVICE_UNAVAILABLE',
        'BILLING_PROVIDER',
        'The payment provider did not answer. Try again in a moment.',
      );
    }
  };
  /** Where people come back to: the app's address and the plan and billing settings. */
  const pageAddress = (path?: string) => {
    const configured =
      config.plugin.get<string | null>(['address'], null) ?? process.env.BETTER_AUTH_URL ?? '';
    const address = configured.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^/]+$/.test(address))
      throw refuse(
        'SERVICE_UNAVAILABLE',
        'BILLING_NO_ADDRESS',
        "Billing needs the app's address: set BETTER_AUTH_URL.",
      );
    return `${address}${path ?? config.plugin.get<string>(['page'], '/settings/billing')}`;
  };
  const back = (page: string, outcome: string) =>
    `${page}${page.includes('?') ? '&' : '?'}billing=${outcome}`;

  // Plans asks billing for the plan an organization pays for, after the plans an admin set by hand.
  const paidPlan = async (organizationId: string): Promise<string | null> => {
    const row = await trusted().billingSubscription.findFirst({
      where: { ownerId: organizationId, status: { in: [...payingStatuses] }, plan: { not: '' } },
      orderBy: { updatedAt: 'desc' },
    });
    return row?.plan ?? null;
  };
  plans().addAssignment({ id: 'billing', planOf: paidPlan });

  let prices: { key: string; at: number; value: Record<string, ProviderPrice> } | null = null;
  const pricesOf = async (from: BillingProvider, ids: string[]) => {
    const key = [...new Set(ids)].sort().join(' ');
    if (prices?.key === key && Date.now() - prices.at < priceTime) return prices.value;
    try {
      const value = await from.prices([...new Set(ids)]);
      prices = { key, at: Date.now(), value };
      return value;
    } catch (error) {
      // Prices read a while ago are better than none.
      if (prices?.key === key) return prices.value;
      throw error;
    }
  };

  /** The organization's customer at the provider; made the first time it pays. */
  const customerOf = async (ctx: RequestContext, from: BillingProvider): Promise<string> => {
    const own = mine(ctx);
    const found = await own.billingCustomer.findFirst({ where: { provider: from.id } });
    if (found) return found.customer;
    const { customer } = await ask(() =>
      from.createCustomer({
        organizationId: organizationOf(ctx),
        ...(ctx.user?.email ? { email: ctx.user.email } : {}),
      }),
    );
    try {
      await own.billingCustomer.create({
        data: { provider: from.id, customer, createdById: ctx.user?.id ?? '' },
      });
      return customer;
    } catch (error) {
      // Two first payments at once: the other one stored the customer.
      const stored = await own.billingCustomer.findFirst({ where: { provider: from.id } });
      if (stored) return stored.customer;
      throw error;
    }
  };
  const ownerOf = async (from: string, customer: string, named: string | null) => {
    const row = customer
      ? await trusted().billingCustomer.findFirst({ where: { provider: from, customer } })
      : null;
    return row?.ownerId ?? named;
  };

  const items = new Map<string, { definition: BillingItemDefinition; plugin: string }>();
  const listeners = new Set<PurchaseListener>();

  /** A subscription as the provider has it now: stored, with the plan its price belongs to. */
  const keepSubscription = async (from: string, subscription: ProviderSubscription) => {
    const db = trusted();
    const stored = await db.billingSubscription.findFirst({
      where: { provider: from, subscription: subscription.id },
    });
    const ownerId =
      stored?.ownerId ?? (await ownerOf(from, subscription.customer, subscription.organizationId));
    if (!ownerId) {
      console.warn('[billing] A subscription of a customer this app does not know was ignored.');
      return false;
    }
    const set = await plans().set();
    // A price no plan names (changed at the provider by hand) keeps the plan it had.
    const named =
      subscription.plan && set?.plans.some((plan) => plan.id === subscription.plan)
        ? subscription.plan
        : '';
    const plan = planOfPrice(set, subscription.price)?.id || stored?.plan || named;
    const data = {
      customer: subscription.customer,
      plan,
      price: subscription.price,
      interval: subscription.interval ?? '',
      status: subscription.status,
      periodEnd: subscription.periodEnd,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    };
    if (stored) {
      await db.billingSubscription.updateMany({ where: { id: stored.id }, data });
      return true;
    }
    try {
      await db.billingSubscription.create({
        data: { ownerId, provider: from, subscription: subscription.id, ...data },
      });
    } catch (error) {
      // Another notification of the same subscription stored it a moment ago.
      const updated = await db.billingSubscription.updateMany({
        where: { provider: from, subscription: subscription.id },
        data,
      });
      if (!updated.count) throw error;
    }
    return true;
  };
  /** A payment for something bought once: recorded once, at the item's price only. */
  const keepPayment = async (from: string, payment: ProviderPayment) => {
    const item = items.get(payment.item)?.definition;
    const fits =
      !!item &&
      Number.isInteger(payment.quantity) &&
      payment.quantity >= 1 &&
      payment.quantity <= (item.max ?? 1) &&
      payment.currency === item.currency.toLowerCase() &&
      payment.amount === item.amount * payment.quantity;
    if (!fits) {
      console.warn(
        `[billing] A payment for "${payment.item.slice(0, 120)}" does not match an item at its price; nothing was recorded.`,
      );
      return false;
    }
    const ownerId = await ownerOf(from, payment.customer, payment.organizationId || null);
    if (!ownerId) return false;
    const db = trusted();
    let row: Purchase;
    try {
      row = await db.billingPurchase.create({
        data: {
          ownerId,
          provider: from,
          reference: payment.id,
          item: payment.item,
          quantity: payment.quantity,
          amount: payment.amount,
          currency: payment.currency,
          buyerId: payment.userId,
        },
      });
    } catch (error) {
      // The provider sent it twice: recorded already.
      if (await db.billingPurchase.findFirst({ where: { provider: from, reference: payment.id } }))
        return true;
      throw error;
    }
    try {
      for (const listener of listeners) await listener(record(row));
    } catch (error) {
      // Not recorded after all: the provider sends it again, and the listeners run again.
      await db.billingPurchase.deleteMany({ where: { id: row.id } });
      throw error;
    }
    return true;
  };

  return {
    /** The organization's plan and billing as the person asking may see it. */
    async state(ctx: RequestContext): Promise<BillingState> {
      const organizationId = organizationOf(ctx);
      const from = provider();
      const own = mine(ctx);
      const [set, canManage, subscription, customer] = await Promise.all([
        plans().set(),
        ctx.can ? ctx.can(manageBilling) : false,
        own.billingSubscription.findFirst({
          where: { status: { in: [...liveStatuses] } },
          orderBy: { updatedAt: 'desc' },
        }),
        from ? own.billingCustomer.findFirst({ where: { provider: from.id } }) : null,
      ]);
      const membership = set ? await plans().of(organizationId) : null;
      let offers: BillingOffer[] = [];
      let problem: string | undefined;
      if (from && set) {
        const sold = set.plans.filter(
          (plan) =>
            !plan.custom &&
            (plan.id === set.default ||
              !!plan.prices?.month ||
              !!plan.prices?.year ||
              !!plan.contact),
        );
        const ids = sold.flatMap((plan) =>
          [plan.prices?.month, plan.prices?.year].filter((id): id is string => !!id),
        );
        let amounts: Record<string, ProviderPrice> = {};
        try {
          if (ids.length) amounts = await pricesOf(from, ids);
        } catch (error) {
          console.error(`[billing] The prices could not be read: ${(error as Error).message}`);
          problem = 'The prices could not be read just now. Try again in a moment.';
        }
        offers = sold.map((plan) => {
          const view = plans().viewOf(plan);
          const priced: BillingOffer['prices'] = {};
          for (const interval of ['month', 'year'] as const) {
            const id = plan.prices?.[interval];
            const price = id ? amounts[id] : undefined;
            if (price) priced[interval] = { amount: price.amount, currency: price.currency };
          }
          return {
            id: plan.id,
            name: plan.name,
            summary: plan.summary,
            contact: plan.contact,
            ...(plan.de ? { de: plan.de } : {}),
            free: plan.id === set.default,
            features: view.features,
            prices: priced,
          };
        });
      }
      return {
        ready: !!from,
        canManage,
        plan: membership
          ? {
              id: membership.plan.id,
              name: membership.plan.name,
              summary: membership.plan.summary,
              ...(membership.plan.de ? { de: membership.plan.de } : {}),
              isDefault: membership.isDefault,
              features: plans().viewOf(membership.plan).features,
            }
          : null,
        subscription: subscription
          ? {
              status: statusOf(subscription.status),
              plan: subscription.plan,
              interval:
                subscription.interval === 'month' || subscription.interval === 'year'
                  ? subscription.interval
                  : null,
              periodEnd: subscription.periodEnd ? subscription.periodEnd.toISOString() : null,
              cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            }
          : null,
        customer: !!customer,
        offers,
        ...(problem ? { problem } : {}),
      };
    },
    /** The provider's page to subscribe to a plan. Refused while a subscription still exists. */
    async checkout(
      ctx: RequestContext,
      input: { plan: string; interval: Interval },
    ): Promise<{ url: string }> {
      const organizationId = organizationOf(ctx);
      const from = needProvider();
      const set = await plans().set();
      const plan = set?.plans.find((item) => item.id === input.plan && !item.custom);
      const price = plan?.prices?.[input.interval];
      if (!plan || !price)
        throw refuse(
          'BAD_REQUEST',
          'BILLING_NO_PRICE',
          `The plan "${input.plan}" is not sold ${input.interval === 'year' ? 'yearly' : 'monthly'}.`,
        );
      const live = await mine(ctx).billingSubscription.findFirst({
        where: { status: { in: [...liveStatuses] } },
      });
      if (live)
        throw refuse(
          'CONFLICT',
          'BILLING_ALREADY_SUBSCRIBED',
          'This organization has a subscription already. Change it under Manage billing.',
        );
      const page = pageAddress();
      const customer = await customerOf(ctx, from);
      return ask(() =>
        from.subscriptionPage({
          customer,
          organizationId,
          userId: ctx.user?.id ?? '',
          plan: plan.id,
          price,
          successUrl: back(page, 'done'),
          cancelUrl: back(page, 'canceled'),
        }),
      );
    },
    /**
     * The provider's page to switch the organization's subscription to another plan or period:
     * the person confirms the price difference there. The plan changes when the provider says so.
     */
    async change(
      ctx: RequestContext,
      input: { plan: string; interval: Interval },
    ): Promise<{ url: string }> {
      organizationOf(ctx);
      const from = needProvider();
      const set = await plans().set();
      const plan = set?.plans.find((item) => item.id === input.plan && !item.custom);
      const price = plan?.prices?.[input.interval];
      if (!plan || !price)
        throw refuse(
          'BAD_REQUEST',
          'BILLING_NO_PRICE',
          `The plan "${input.plan}" is not sold ${input.interval === 'year' ? 'yearly' : 'monthly'}.`,
        );
      const live = await mine(ctx).billingSubscription.findFirst({
        where: { provider: from.id, status: { in: [...liveStatuses] } },
        orderBy: { updatedAt: 'desc' },
      });
      if (!live)
        throw refuse(
          'CONFLICT',
          'BILLING_NO_SUBSCRIPTION',
          'This organization has no subscription to change.',
        );
      if (live.price === price)
        throw refuse('CONFLICT', 'BILLING_SAME_PLAN', 'The organization pays for this already.');
      const page = pageAddress();
      if (!from.planChangePage)
        return ask(() => from.portalPage({ customer: live.customer, returnUrl: page }));
      return ask(() =>
        from.planChangePage!({
          customer: live.customer,
          subscription: live.subscription,
          price,
          returnUrl: back(page, 'changed'),
        }),
      );
    },
    /**
     * A checkout the person just finished, read back from the provider (never taken from the
     * browser) and recorded at once when it belongs to this organization; the notification that
     * follows finds it recorded. `handled` is false for anything else.
     */
    async confirm(ctx: RequestContext, input: { session: string }): Promise<{ handled: boolean }> {
      const organizationId = organizationOf(ctx);
      const from = provider();
      if (!from?.confirmation) return { handled: false };
      const found = await ask(() => from.confirmation!(input.session));
      if (found?.kind === 'subscription') {
        const { customer, organizationId: named } = found.subscription;
        if ((await ownerOf(from.id, customer, named)) !== organizationId) return { handled: false };
        return { handled: await keepSubscription(from.id, found.subscription) };
      }
      if (found?.kind === 'payment') {
        const { customer, organizationId: named } = found.payment;
        if ((await ownerOf(from.id, customer, named || null)) !== organizationId)
          return { handled: false };
        return { handled: await keepPayment(from.id, found.payment) };
      }
      return { handled: false };
    },
    /** The organization's own billing page at the provider: card, invoices, cancelling. */
    async portal(ctx: RequestContext): Promise<{ url: string }> {
      organizationOf(ctx);
      const from = needProvider();
      const found = await mine(ctx).billingCustomer.findFirst({ where: { provider: from.id } });
      if (!found)
        throw refuse(
          'NOT_FOUND',
          'BILLING_NO_CUSTOMER',
          'This organization has not paid for anything yet.',
        );
      const page = pageAddress();
      return ask(() => from.portalPage({ customer: found.customer, returnUrl: page }));
    },
    /** The provider's page to pay once for an item. `path` is the app's page to come back to. */
    async buy(
      ctx: RequestContext,
      input: { item: string; quantity?: number; path?: string },
    ): Promise<{ url: string }> {
      const organizationId = organizationOf(ctx);
      const from = needProvider();
      const item = items.get(input.item)?.definition;
      const quantity = input.quantity ?? 1;
      if (!item || quantity > (item.max ?? 1))
        throw refuse('BAD_REQUEST', 'BILLING_UNKNOWN_ITEM', `"${input.item}" cannot be bought.`);
      const page = pageAddress(input.path);
      const customer = await customerOf(ctx, from);
      return ask(() =>
        from.paymentPage({
          customer,
          organizationId,
          userId: ctx.user?.id ?? '',
          item: input.item,
          name: item.name,
          amount: item.amount,
          currency: item.currency.toLowerCase(),
          quantity,
          successUrl: back(page, 'paid'),
          cancelUrl: back(page, 'canceled'),
        }),
      );
    },
    /** Trusted: one notification of the provider. Refused unless the provider signed it. */
    async receive(input: {
      body: string;
      headers: Readonly<Record<string, string>>;
    }): Promise<{ handled: boolean }> {
      const from = provider();
      if (!from) throw refuse('NOT_FOUND', 'BILLING_OFF', 'Payments are not set up in this app.');
      const notification = await ask(() => from.notification(input));
      if (!notification)
        throw refuse('BAD_REQUEST', 'BILLING_SIGNATURE', 'The payment provider did not sign this.');
      if (notification.kind === 'subscription')
        return { handled: await keepSubscription(from.id, notification.subscription) };
      if (notification.kind === 'payment')
        return { handled: await keepPayment(from.id, notification.payment) };
      return { handled: false };
    },
    /** Trusted: what an organization bought, newest first; one item only with `item`. */
    async purchases(organizationId: string, item?: string): Promise<BillingPurchaseRecord[]> {
      const rows = await trusted().billingPurchase.findMany({
        where: { ownerId: organizationId, ...(item ? { item } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });
      return rows.map(record);
    },
    /** Reacts to every purchase recorded from now on; returns its removal. */
    onPurchase(listener: PurchaseListener): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** The plan an organization pays for; null when it pays for none. */
    paidPlan,
    /** Makes an item buyable (the file kind `billing-items` does it); returns its removal. */
    addItem(id: string, definition: BillingItemDefinition, plugin = ''): () => void {
      const taken = items.get(id);
      if (taken)
        throw new Error(
          `Billing: the item "${id}" is declared twice (${taken.plugin || 'the app'} and ${plugin || 'the app'}).`,
        );
      if (!Number.isInteger(definition.amount) || definition.amount < 1)
        throw new Error(`Billing: the item "${id}" needs a price in the smallest unit (cents).`);
      if (!/^[a-z]{3}$/i.test(definition.currency))
        throw new Error(`Billing: the item "${id}" needs a three-letter currency such as "eur".`);
      items.set(id, { definition, plugin });
      return () => {
        if (items.get(id)?.definition === definition) items.delete(id);
      };
    },
    /** The items that can be bought. */
    items: () => [...items].map(([id, entry]) => ({ id, ...entry.definition })),
    /** Whether payments are set up: a provider is installed and its keys are set. */
    ready: () => provider() !== null,
  };
}
export type BillingStore = ReturnType<typeof create>;
export default defineService(create as never, {
  requires: ['data.database', 'plans.plans'],
}) as ReturnType<typeof defineService<BillingStore>>;
