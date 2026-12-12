import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// Stripe without its SDK: the handful of calls billing needs, and the check of a signed webhook.
// Moved from KnightCMS (its AI credits bought packs this way) and made general. Keys live in the
// server's environment and never leave it: they are not returned, logged or put in an error.

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  /** Where Stripe's API answers. Default `https://api.stripe.com`; a local stand-in (stripe-mock) for tests. */
  api?: string;
};
const keyPattern = /^(sk|rk)_(test|live)_[A-Za-z0-9]{8,200}$/;
const secretPattern = /^whsec_[A-Za-z0-9_]{8,200}$/;
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Both keys from the environment, or null when buying is not set up. `prefix` names them:
 * `STRIPE` reads `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. `STRIPE_API_URL` (the prefix's
 * `_API_URL`) points the calls at a local stand-in; only an address on this computer is taken.
 */
export function stripeConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
  prefix = 'STRIPE',
): StripeConfig | null {
  const secretKey = env[`${prefix}_SECRET_KEY`]?.trim() ?? '';
  const webhookSecret = env[`${prefix}_WEBHOOK_SECRET`]?.trim() ?? '';
  if (!keyPattern.test(secretKey) || !secretPattern.test(webhookSecret)) return null;
  const api = env[`${prefix}_API_URL`]?.trim().replace(/\/+$/, '');
  return api && local.test(api) ? { secretKey, webhookSecret, api } : { secretKey, webhookSecret };
}

/** What Stripe said about a refusal, for the server's log: never shown to the person. */
export type StripeRefusal = {
  /** Stripe's own code (`parameter_missing`), when it gave one. */
  code?: string;
  /** The field it refused (`line_items[0]`). */
  param?: string;
  /** The request's id (`req_…`): the full story is under it in Stripe's dashboard (Developers › Logs). */
  request?: string;
  /** Stripe's words, shortened, with anything that looks like a key taken out. */
  message?: string;
};
const keyLike = /\b(sk|rk|pk|whsec)_[A-Za-z0-9_*.]{4,}/g;
const short = (value: unknown, length: number) =>
  typeof value === 'string' && value ? value.replace(keyLike, '$1_…').slice(0, length) : undefined;
/**
 * A refusal or failure of Stripe's API. The message is for the server's log: the status, Stripe's
 * error type and what it said about the request (`refusal`), never a key.
 */
export class StripeError extends Error {
  /**
   * Stripe refused the request itself (a 4xx that is no timeout, lock or rate limit): asking again
   * gets the same answer. Billing reads it to tell people so instead of "try again".
   */
  readonly refused: boolean;
  constructor(
    readonly status: number,
    readonly type: string,
    readonly refusal: StripeRefusal = {},
  ) {
    const facts = [
      type,
      refusal.code,
      refusal.param && `field ${refusal.param}`,
      refusal.request && `request ${refusal.request}`,
    ].filter(Boolean);
    super(
      `Stripe answered ${status}${facts.length ? ` (${facts.join(', ')})` : ''}.${refusal.message ? ` ${refusal.message}` : ''}`,
    );
    this.name = 'StripeError';
    this.refused = status >= 400 && status < 500 && ![408, 409, 429].includes(status);
  }
}

/**
 * The version of Stripe's API every call speaks, so the answers keep their shape when the account's
 * own default moves on (the Stripe SDK pins one the same way). From this version on a
 * subscription's period sits on its item; `getSubscription` reads both places.
 */
export const stripeVersion = '2025-03-31.basil';

type Send = typeof fetch;
/** One call to Stripe's API with form fields; answers its JSON. `send` is fetch (tests pass their own). */
export async function stripeCall<T = Record<string, unknown>>(
  config: StripeConfig,
  method: 'GET' | 'POST',
  path: string,
  fields: Record<string, string> = {},
  options: { idempotencyKey?: string; send?: Send } = {},
): Promise<T> {
  const base = config.api ?? 'https://api.stripe.com';
  const form = new URLSearchParams(fields).toString();
  const url = `${base}${path}${method === 'GET' && form ? `?${form}` : ''}`;
  const headers: Record<string, string> = {
    authorization: `Bearer ${config.secretKey}`,
    'stripe-version': stripeVersion,
  };
  if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded';
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;
  const send = options.send ?? fetch;
  const response = await send(url, {
    method,
    headers,
    ...(method === 'POST' ? { body: form } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: { type?: unknown; code?: unknown; param?: unknown; message?: unknown } })
    | null;
  if (!response.ok || !data || typeof data !== 'object') {
    const said = data?.error;
    const refusal: StripeRefusal = {};
    const code = short(said?.code, 60);
    const param = short(said?.param, 100);
    const request = short(response.headers?.get?.('request-id'), 60);
    const message = short(said?.message, 400);
    if (code) refusal.code = code;
    if (param) refusal.param = param;
    if (request) refusal.request = request;
    if (message) refusal.message = message;
    throw new StripeError(
      response.status,
      typeof said?.type === 'string' ? said.type.slice(0, 60) : '',
      refusal,
    );
  }
  return data;
}

/** A hosted page's address as Stripe answers it: https, or the local stand-in's own address. */
function hostedPage(config: StripeConfig, value: unknown): string {
  if (typeof value !== 'string') throw new StripeError(502, 'no_url');
  const fromStandIn = !!config.api && value.startsWith(`${config.api}/`);
  if (!value.startsWith('https://') && !fromStandIn) throw new StripeError(502, 'unsafe_url');
  return value;
}
const metadataFields = (prefix: string, values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`${prefix}[${key}]`, value.slice(0, 500)]),
  );

/** A customer for one organization. */
export async function createCustomer(
  config: StripeConfig,
  input: { organizationId: string; email?: string; name?: string },
  send?: Send,
): Promise<{ id: string }> {
  const fields: Record<string, string> = { 'metadata[organizationId]': input.organizationId };
  if (input.email) fields.email = input.email;
  if (input.name) fields.name = input.name;
  // The same call twice (a double click) answers the same customer; other details make a new one,
  // and billing keeps the first it stored.
  const same = createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 32);
  const data = await stripeCall<{ id?: unknown }>(config, 'POST', '/v1/customers', fields, {
    idempotencyKey: `bitakit-customer-${same}`,
    send,
  });
  if (typeof data.id !== 'string') throw new StripeError(502, 'no_id');
  return { id: data.id };
}

export type CheckoutBase = {
  organizationId: string;
  userId: string;
  successUrl: string;
  cancelUrl: string;
  /** The organization's customer; without one Stripe makes a guest payment. */
  customer?: string;
  /** More to keep with the payment (`metadata[...]`). */
  metadata?: Record<string, string>;
  /**
   * `false`: this payment is not sold by Stripe as the merchant of record, even where the Stripe
   * account has Managed Payments on by default. Left out: the account's own default decides.
   */
  managedPayments?: boolean;
};
/** `managed_payments[enabled]` only when the app said so; Stripe's default stays otherwise. */
const managed = (input: CheckoutBase): Record<string, string> =>
  input.managedPayments === undefined
    ? {}
    : { 'managed_payments[enabled]': String(input.managedPayments) };
/** A Stripe product tax code: `txcd_` and eight digits. */
export const taxCodePattern = /^txcd_\d{8}$/;
/** The hosted payment page for a subscription to one price. The subscription carries the organization. */
export async function subscriptionCheckout(
  config: StripeConfig,
  input: CheckoutBase & { price: string },
  send?: Send,
): Promise<{ id: string; url: string }> {
  // Whose it is comes last: no other value can take its place.
  const metadata = {
    ...input.metadata,
    organizationId: input.organizationId,
    userId: input.userId,
  };
  const data = await stripeCall<{ id?: unknown; url?: unknown }>(
    config,
    'POST',
    '/v1/checkout/sessions',
    {
      mode: 'subscription',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.organizationId,
      'line_items[0][price]': input.price,
      'line_items[0][quantity]': '1',
      ...(input.customer ? { customer: input.customer } : {}),
      ...managed(input),
      ...metadataFields('metadata', metadata),
      ...metadataFields('subscription_data[metadata]', metadata),
    },
    { send },
  );
  if (typeof data.id !== 'string') throw new StripeError(502, 'no_id');
  return { id: data.id, url: hostedPage(config, data.url) };
}
/**
 * The hosted payment page for something paid once (amount in the smallest unit, per piece).
 * `taxCode` says what kind of thing it is (Stripe's product tax codes): Stripe needs it to work
 * out tax, and refuses the page without one where the account sells through Managed Payments.
 */
export async function paymentCheckout(
  config: StripeConfig,
  input: CheckoutBase & {
    name: string;
    amount: number;
    currency: string;
    quantity?: number;
    taxCode?: string;
  },
  send?: Send,
): Promise<{ id: string; url: string }> {
  if (input.taxCode !== undefined && !taxCodePattern.test(input.taxCode))
    throw new StripeError(400, 'bad_tax_code');
  const data = await stripeCall<{ id?: unknown; url?: unknown }>(
    config,
    'POST',
    '/v1/checkout/sessions',
    {
      mode: 'payment',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.organizationId,
      'line_items[0][quantity]': String(input.quantity ?? 1),
      'line_items[0][price_data][currency]': input.currency,
      'line_items[0][price_data][unit_amount]': String(input.amount),
      'line_items[0][price_data][product_data][name]': input.name,
      ...(input.taxCode
        ? { 'line_items[0][price_data][product_data][tax_code]': input.taxCode }
        : {}),
      ...(input.customer ? { customer: input.customer } : {}),
      ...managed(input),
      ...metadataFields('metadata', {
        ...input.metadata,
        organizationId: input.organizationId,
        userId: input.userId,
      }),
    },
    { send },
  );
  if (typeof data.id !== 'string') throw new StripeError(502, 'no_id');
  return { id: data.id, url: hostedPage(config, data.url) };
}
/** The customer's own billing page at Stripe: card, invoices, cancelling, changing the plan. */
export async function portalSession(
  config: StripeConfig,
  input: { customer: string; returnUrl: string },
  send?: Send,
): Promise<{ url: string }> {
  const data = await stripeCall<{ url?: unknown }>(
    config,
    'POST',
    '/v1/billing_portal/sessions',
    { customer: input.customer, return_url: input.returnUrl },
    { send },
  );
  return { url: hostedPage(config, data.url) };
}
/**
 * Stripe's page to switch a subscription's one item to another price: the person sees the price
 * difference and confirms there, then comes back to `returnUrl`. Stripe applies the change itself
 * and notifies; the portal needs no setup for it.
 */
export async function planChangeSession(
  config: StripeConfig,
  input: { customer: string; subscription: string; item: string; price: string; returnUrl: string },
  send?: Send,
): Promise<{ url: string }> {
  const data = await stripeCall<{ url?: unknown }>(
    config,
    'POST',
    '/v1/billing_portal/sessions',
    {
      customer: input.customer,
      return_url: input.returnUrl,
      'flow_data[type]': 'subscription_update_confirm',
      'flow_data[subscription_update_confirm][subscription]': input.subscription,
      'flow_data[subscription_update_confirm][items][0][id]': input.item,
      'flow_data[subscription_update_confirm][items][0][price]': input.price,
      'flow_data[subscription_update_confirm][items][0][quantity]': '1',
      'flow_data[after_completion][type]': 'redirect',
      'flow_data[after_completion][redirect][return_url]': input.returnUrl,
    },
    { send },
  );
  return { url: hostedPage(config, data.url) };
}

export type StripeSubscription = {
  id: string;
  customer: string;
  /** The id of its one item (`si_…`): a plan change names it. */
  item: string;
  status: string;
  price: string;
  interval: 'month' | 'year' | null;
  /** When the paid time runs out: the end of the period, or the date it was set to end. */
  periodEnd: Date | null;
  /** Ends then instead of renewing. */
  cancelAtPeriodEnd: boolean;
  metadata: Record<string, string>;
};
const seconds = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? new Date(value * 1000) : null;
const texts = (value: unknown): Record<string, string> =>
  value && typeof value === 'object'
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    : {};
/** A subscription as Stripe has it now. Reads both places Stripe has kept the period's end. */
export async function getSubscription(
  config: StripeConfig,
  id: string,
  send?: Send,
): Promise<StripeSubscription> {
  if (!/^sub_[A-Za-z0-9_]{1,200}$/.test(id)) throw new StripeError(400, 'bad_id');
  const data = await stripeCall<Record<string, unknown>>(
    config,
    'GET',
    `/v1/subscriptions/${id}`,
    {},
    { send },
  );
  const items = (data.items as { data?: Record<string, unknown>[] } | undefined)?.data ?? [];
  const item = items[0] ?? {};
  const price = (item.price ?? {}) as { id?: unknown; recurring?: { interval?: unknown } | null };
  const interval = price.recurring?.interval;
  const customer =
    typeof data.customer === 'string'
      ? data.customer
      : typeof (data.customer as { id?: unknown } | null)?.id === 'string'
        ? (data.customer as { id: string }).id
        : '';
  const cancelAt = seconds(data.cancel_at);
  return {
    id: String(data.id ?? id),
    customer,
    item: typeof item.id === 'string' ? item.id : '',
    status: typeof data.status === 'string' ? data.status : '',
    price: typeof price.id === 'string' ? price.id : '',
    interval: interval === 'month' || interval === 'year' ? interval : null,
    periodEnd: cancelAt ?? seconds(data.current_period_end) ?? seconds(item.current_period_end),
    cancelAtPeriodEnd: data.cancel_at_period_end === true || cancelAt !== null,
    metadata: texts(data.metadata),
  };
}
/** A price as Stripe has it: amount in the smallest unit, currency, and how often it is paid. */
export async function getPrice(
  config: StripeConfig,
  id: string,
  send?: Send,
): Promise<{
  amount: number;
  currency: string;
  interval: 'month' | 'year' | null;
  active: boolean;
}> {
  if (!/^price_[A-Za-z0-9_]{1,200}$/.test(id)) throw new StripeError(400, 'bad_id');
  const data = await stripeCall<Record<string, unknown>>(
    config,
    'GET',
    `/v1/prices/${id}`,
    {},
    { send },
  );
  const interval = (data.recurring as { interval?: unknown } | null | undefined)?.interval;
  if (typeof data.unit_amount !== 'number' || typeof data.currency !== 'string')
    throw new StripeError(502, 'no_amount');
  return {
    amount: data.unit_amount,
    currency: data.currency.toLowerCase(),
    interval: interval === 'month' || interval === 'year' ? interval : null,
    active: data.active !== false,
  };
}

const tolerance = 300;
/** Whether Stripe signed exactly this body with the endpoint's secret, not more than 5 minutes ago. */
export function signedByStripe(
  header: string | null | undefined,
  body: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!header || header.length > 2000) return false;
  const parts = header.split(',').map((part) => part.trim().split('='));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts
    .filter(([key, value]) => key === 'v1' && value)
    .map(([, value]) => value!);
  if (
    !Number.isInteger(timestamp) ||
    !signatures.length ||
    Math.abs(Math.floor(now / 1000) - timestamp) > tolerance
  )
    return false;
  const expected = Buffer.from(
    createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex'),
  );
  // Every candidate is compared, each in constant time.
  return signatures
    .map((signature) => {
      const given = Buffer.from(signature);
      return given.length === expected.length && timingSafeEqual(given, expected);
    })
    .includes(true);
}
/** For tests and local trials: the header Stripe would send for this body. */
export const stripeSignature = (body: string, secret: string, now = Date.now()) => {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
};

export type PaidSession = {
  sessionId: string;
  mode: 'payment' | 'subscription';
  customer: string;
  subscription: string;
  organizationId: string;
  userId: string;
  /**
   * The price of what was bought, in the smallest unit: Stripe's subtotal, before discounts and
   * before tax Stripe adds on top. (The total changes with the buyer's country once tax is on.)
   */
  amount: number;
  currency: string;
  metadata: Record<string, string>;
};
/**
 * A signed event's checkout session that is paid in full, or null for every other event. Read the
 * body only after `signedByStripe` said yes.
 */
export function paidSession(body: string): PaidSession | null {
  let event: { type?: unknown; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(body);
  } catch {
    return null;
  }
  if (
    event.type !== 'checkout.session.completed' &&
    event.type !== 'checkout.session.async_payment_succeeded'
  )
    return null;
  return paidCheckout(event.data?.object ?? {});
}
/** A checkout session as Stripe has it now: the person came back from it with its id. */
export async function getCheckoutSession(
  config: StripeConfig,
  id: string,
  send?: Send,
): Promise<Record<string, unknown>> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{1,250}$/.test(id)) throw new StripeError(400, 'bad_id');
  return stripeCall<Record<string, unknown>>(
    config,
    'GET',
    `/v1/checkout/sessions/${id}`,
    {},
    { send },
  );
}
/**
 * A completed checkout session that is paid in full, or null. A subscription's session counts
 * once it is complete: its subscription then says itself whether it runs.
 */
export function paidCheckout(session: Record<string, unknown>): PaidSession | null {
  const metadata = texts(session.metadata);
  const text = (value: unknown) => (typeof value === 'string' && value.length <= 200 ? value : '');
  if (session.mode !== 'payment' && session.mode !== 'subscription') return null;
  // A subscription's first payment may still be on its way; the subscription itself says when it runs.
  if (session.mode === 'payment' && session.payment_status !== 'paid') return null;
  const amount =
    typeof session.amount_subtotal === 'number' ? session.amount_subtotal : session.amount_total;
  if (typeof amount !== 'number') return null;
  const paid: PaidSession = {
    sessionId: text(session.id),
    mode: session.mode,
    customer: text(session.customer),
    subscription: text(session.subscription),
    organizationId: text(metadata.organizationId) || text(session.client_reference_id),
    userId: text(metadata.userId),
    amount,
    currency: text(session.currency).toLowerCase(),
    metadata,
  };
  return paid.sessionId && paid.organizationId ? paid : null;
}
/** The event's type and the id of its object, or null when the body is not an event. */
export function eventOf(body: string): { type: string; object: Record<string, unknown> } | null {
  try {
    const event = JSON.parse(body) as { type?: unknown; data?: { object?: unknown } };
    const object = event.data?.object;
    return typeof event.type === 'string' && object && typeof object === 'object'
      ? { type: event.type, object: object as Record<string, unknown> }
      : null;
  } catch {
    return null;
  }
}
