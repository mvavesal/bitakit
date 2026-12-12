import { defineService, type ServerServiceContext } from '@bitakit/core/server';
import {
  billingProvider,
  type BillingNotification,
  type BillingProvider,
  type ProviderPrice,
  type ProviderSubscription,
  type SubscriptionStatus,
} from '@bitakit/billing';
import {
  createCustomer,
  eventOf,
  getCheckoutSession,
  getPrice,
  getSubscription,
  paidCheckout,
  paidSession,
  paymentCheckout,
  planChangeSession,
  portalSession,
  signedByStripe,
  stripeConfig,
  StripeError,
  subscriptionCheckout,
  taxCodePattern,
  type PaidSession,
  type StripeConfig,
} from '../../stripe.js';

// Stripe as billing's payment provider. The keys are read from the environment on every call, so
// the app starts without them and billing shows the plan only until both are set.

const statuses: readonly SubscriptionStatus[] = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'paused',
];
/** The events that say a subscription changed; each is answered by asking Stripe for it again. */
const subscriptionEvents = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
]);
/**
 * Stripe puts the checkout session's id into the success address (`{CHECKOUT_SESSION_ID}` is its
 * template, written as it is), so billing can read the checkout back when the person returns.
 */
const withSession = (url: string) =>
  `${url}${url.includes('?') ? '&' : '?'}session={CHECKOUT_SESSION_ID}`;

function create({ config }: ServerServiceContext): BillingProvider {
  // What the app says about tax (`configOverrides['billing-stripe']`), read on every call.
  /** The Stripe product tax code of what the app sells once; checked here so a typo stops the start. */
  const taxCode = (): string | undefined => {
    const said = config.plugin.get<string | null>(['taxCode'], null);
    if (said === null || said === '') return undefined;
    if (typeof said !== 'string' || !taxCodePattern.test(said))
      throw new Error(
        `billing-stripe: taxCode "${String(said)}" is not a Stripe product tax code such as "txcd_10103001".`,
      );
    return said;
  };
  taxCode();
  /** `false`: not sold through Stripe's Managed Payments, whatever the Stripe account's default. */
  const managedPayments = (): boolean | undefined => {
    const said = config.plugin.get<boolean | null>(['managedPayments'], null);
    return typeof said === 'boolean' ? said : undefined;
  };
  const keys = (): StripeConfig => {
    const found = stripeConfig(process.env);
    if (!found)
      throw new Error('Stripe is not set up: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.');
    return found;
  };
  /** The subscription as Stripe has it now, whatever the event said. */
  const fresh = async (config: StripeConfig, id: string): Promise<ProviderSubscription> => {
    const subscription = await getSubscription(config, id);
    return {
      id: subscription.id,
      customer: subscription.customer,
      organizationId: subscription.metadata.organizationId || null,
      plan: subscription.metadata.plan || null,
      status: statuses.includes(subscription.status as SubscriptionStatus)
        ? (subscription.status as SubscriptionStatus)
        : 'incomplete',
      price: subscription.price,
      interval: subscription.interval,
      periodEnd: subscription.periodEnd,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    };
  };
  /** A paid checkout as billing records it: its subscription asked for again, or the payment. */
  const recorded = async (
    config: StripeConfig,
    paid: PaidSession,
  ): Promise<BillingNotification> => {
    if (paid.mode === 'subscription')
      return paid.subscription.startsWith('sub_')
        ? { kind: 'subscription', subscription: await fresh(config, paid.subscription) }
        : { kind: 'other' };
    const quantity = Number(paid.metadata.quantity ?? '1');
    return paid.metadata.item
      ? {
          kind: 'payment',
          payment: {
            id: paid.sessionId,
            customer: paid.customer,
            organizationId: paid.organizationId,
            userId: paid.userId,
            item: paid.metadata.item,
            quantity: Number.isInteger(quantity) ? quantity : 0,
            amount: paid.amount,
            currency: paid.currency,
          },
        }
      : { kind: 'other' };
  };
  return {
    id: 'stripe',
    ready: () => stripeConfig(process.env) !== null,
    async createCustomer(input) {
      const { id } = await createCustomer(keys(), input);
      return { customer: id };
    },
    async subscriptionPage(input) {
      const { url } = await subscriptionCheckout(keys(), {
        organizationId: input.organizationId,
        userId: input.userId,
        customer: input.customer,
        price: input.price,
        successUrl: withSession(input.successUrl),
        cancelUrl: input.cancelUrl,
        metadata: { plan: input.plan },
        managedPayments: managedPayments(),
      });
      return { url };
    },
    async paymentPage(input) {
      const { url } = await paymentCheckout(keys(), {
        organizationId: input.organizationId,
        userId: input.userId,
        customer: input.customer,
        name: input.name,
        amount: input.amount,
        currency: input.currency,
        quantity: input.quantity,
        successUrl: withSession(input.successUrl),
        cancelUrl: input.cancelUrl,
        metadata: { item: input.item, quantity: String(input.quantity) },
        taxCode: taxCode(),
        managedPayments: managedPayments(),
      });
      return { url };
    },
    portalPage: (input) => portalSession(keys(), input),
    async planChangePage(input) {
      const config = keys();
      const now = await getSubscription(config, input.subscription);
      // Stripe's confirm page changes one item; billing's subscriptions have exactly one.
      if (!now.item) throw new StripeError(409, 'no_item');
      return planChangeSession(config, {
        customer: input.customer,
        subscription: now.id,
        item: now.item,
        price: input.price,
        returnUrl: input.returnUrl,
      });
    },
    async confirmation(session) {
      const config = keys();
      let found: Record<string, unknown>;
      try {
        found = await getCheckoutSession(config, session);
      } catch (error) {
        // An id Stripe does not know (or not one at all) confirms nothing.
        if (error instanceof StripeError && (error.status === 400 || error.status === 404))
          return null;
        throw error;
      }
      const paid = found.status === 'complete' ? paidCheckout(found) : null;
      return paid ? recorded(config, paid) : null;
    },
    async prices(ids) {
      const config = keys();
      const found = await Promise.all(
        ids.map(async (id): Promise<[string, ProviderPrice] | null> => {
          try {
            const price = await getPrice(config, id);
            return price.active
              ? [id, { amount: price.amount, currency: price.currency, interval: price.interval }]
              : null;
          } catch (error) {
            // A price Stripe does not know (deleted, or from the other mode) is not offered.
            if (error instanceof StripeError && (error.status === 404 || error.status === 400))
              return null;
            throw error;
          }
        }),
      );
      return Object.fromEntries(found.filter((entry) => entry !== null));
    },
    async notification({ body, headers }): Promise<BillingNotification | null> {
      const config = keys();
      if (!signedByStripe(headers['stripe-signature'], body, config.webhookSecret)) return null;
      const event = eventOf(body);
      if (!event) return { kind: 'other' };
      if (subscriptionEvents.has(event.type)) {
        const id = event.object.id;
        return typeof id === 'string' && id.startsWith('sub_')
          ? { kind: 'subscription', subscription: await fresh(config, id) }
          : { kind: 'other' };
      }
      const paid = paidSession(body);
      return paid ? recorded(config, paid) : { kind: 'other' };
    },
  };
}
export default defineService(create as never, { provides: billingProvider }) as ReturnType<
  typeof defineService<BillingProvider>
>;
