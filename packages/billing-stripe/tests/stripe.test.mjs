import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createRuntime, definePlugin } from '@bitakit/core';
import {
  getSubscription,
  paidSession,
  paymentCheckout,
  signedByStripe,
  StripeError,
  stripeCall,
  stripeConfig,
  stripeSignature,
  stripeVersion,
  subscriptionCheckout,
} from '../dist/index.js';
import provider from '../dist/server/services/provider.js';

const secretKey = `sk_test_${'a'.repeat(24)}`;
const webhookSecret = `whsec_${'b'.repeat(24)}`;
const keys = { STRIPE_SECRET_KEY: secretKey, STRIPE_WEBHOOK_SECRET: webhookSecret };

test('keys, signatures and paid sessions', () => {
  assert.equal(stripeConfig({}), null);
  assert.equal(stripeConfig({ STRIPE_SECRET_KEY: secretKey }), null);
  assert.equal(stripeConfig({ ...keys, STRIPE_SECRET_KEY: 'pk_test_abcdefghijk' }), null);
  assert.deepEqual(stripeConfig(keys), { secretKey, webhookSecret });
  // Only a stand-in on this computer replaces Stripe's address.
  assert.equal(stripeConfig({ ...keys, STRIPE_API_URL: 'https://evil.example' }).api, undefined);
  assert.equal(
    stripeConfig({ ...keys, STRIPE_API_URL: 'http://127.0.0.1:12111/' }).api,
    'http://127.0.0.1:12111',
  );
  assert.ok(stripeConfig({ AI_SECRET_KEY: secretKey, AI_WEBHOOK_SECRET: webhookSecret }, 'AI'));

  const body = JSON.stringify({ any: 'body' });
  assert.equal(signedByStripe(stripeSignature(body, webhookSecret), body, webhookSecret), true);
  assert.equal(
    signedByStripe(stripeSignature(body, webhookSecret), `${body} `, webhookSecret),
    false,
  );
  assert.equal(
    signedByStripe(stripeSignature(body, `whsec_${'c'.repeat(24)}`), body, webhookSecret),
    false,
  );
  assert.equal(
    signedByStripe(
      stripeSignature(body, webhookSecret, Date.now() - 6 * 60_000),
      body,
      webhookSecret,
    ),
    false,
  );
  for (const header of [null, '', 't=abc,v1=00', 'v1=00', `t=${Math.floor(Date.now() / 1000)}`])
    assert.equal(signedByStripe(header, body, webhookSecret), false);

  const session = (over = {}) =>
    JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_1',
          mode: 'payment',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'EUR',
          customer: 'cus_1',
          metadata: { organizationId: 'studio', userId: 'ada', item: 'ai.credits-500' },
          ...over,
        },
      },
    });
  assert.deepEqual(
    [paidSession(session()).organizationId, paidSession(session()).currency],
    ['studio', 'eur'],
  );
  assert.equal(paidSession(session({ payment_status: 'unpaid' })), null);
  assert.equal(paidSession(session({ metadata: {} })), null);
  assert.equal(paidSession('not json'), null);
  // The amount is the price of what was bought: tax Stripe adds on top and a discount change the
  // total, never the subtotal. Without a subtotal (older events) the total counts.
  assert.equal(paidSession(session()).amount, 2000);
  assert.equal(paidSession(session({ amount_subtotal: 2000, amount_total: 2380 })).amount, 2000);
  assert.equal(paidSession(session({ amount_subtotal: 2000, amount_total: 0 })).amount, 2000);
});

test('the Stripe calls, without the SDK', async () => {
  const sent = [];
  const send = async (url, init) => {
    sent.push({ url, init });
    return new Response(
      JSON.stringify(
        url.includes('/subscriptions/')
          ? {
              id: 'sub_old',
              customer: { id: 'cus_1' },
              status: 'active',
              current_period_end: 1767225600,
              cancel_at: 1798761600,
              metadata: { organizationId: 'studio' },
              items: { data: [{ price: { id: 'price_1', recurring: { interval: 'year' } } }] },
            }
          : { id: 'cs_1', url: 'http://not-https.example/pay' },
      ),
      { status: 200 },
    );
  };
  const config = stripeConfig(keys);
  // A page that is not https is never handed to a browser.
  await assert.rejects(
    subscriptionCheckout(
      config,
      {
        organizationId: 'studio',
        userId: 'ada',
        price: 'price_1',
        successUrl: 'x',
        cancelUrl: 'y',
      },
      send,
    ),
    /unsafe_url/,
  );
  assert.equal(sent[0].init.headers.authorization, `Bearer ${secretKey}`);
  // Every call names the API version its answers are read by.
  assert.equal(sent[0].init.headers['stripe-version'], stripeVersion);
  // The older place of the period's end, and a date set to end on: it ends then.
  const old = await getSubscription(config, 'sub_old', send);
  assert.deepEqual(
    [old.customer, old.price, old.interval, old.periodEnd.getTime(), old.cancelAtPeriodEnd],
    ['cus_1', 'price_1', 'year', 1798761600 * 1000, true],
  );
  await assert.rejects(getSubscription(config, '../customers', send), /bad_id/);

  // What the app says about tax travels with a payment; said nothing, nothing is sent.
  const pages = [];
  const page = async (url, init) => {
    pages.push(new URLSearchParams(init.body));
    return new Response(JSON.stringify({ id: 'cs_2', url: 'https://checkout.example/pay' }), {
      status: 200,
    });
  };
  const item = {
    organizationId: 'studio',
    userId: 'ada',
    name: '500 AI credits',
    amount: 1000,
    currency: 'eur',
    successUrl: 'https://app.example/a',
    cancelUrl: 'https://app.example/b',
  };
  await paymentCheckout(config, item, page);
  await paymentCheckout(
    config,
    { ...item, taxCode: 'txcd_10103001', managedPayments: false },
    page,
  );
  assert.deepEqual(
    pages.map((form) => [
      form.get('line_items[0][price_data][product_data][tax_code]'),
      form.get('managed_payments[enabled]'),
    ]),
    [
      [null, null],
      ['txcd_10103001', 'false'],
    ],
  );
  await assert.rejects(paymentCheckout(config, { ...item, taxCode: 'saas' }, page), /bad_tax_code/);
  assert.equal(pages.length, 2, 'a tax code that is none is never sent');

  // A refusal says why, for the server's log: Stripe's code, field, request id and words. A key
  // never appears, even where Stripe's words would name one.
  const refuse = async () =>
    new Response(
      JSON.stringify({
        error: {
          type: 'invalid_request_error',
          code: 'parameter_missing',
          param: 'line_items[0]',
          message: `The product tax code is missing. (key ${secretKey})`,
        },
      }),
      { status: 400, headers: { 'request-id': 'req_123' } },
    );
  const refusal = await stripeCall(
    config,
    'POST',
    '/v1/checkout/sessions',
    {},
    { send: refuse },
  ).then(
    () => null,
    (error) => error,
  );
  assert.equal(
    refusal.message,
    'Stripe answered 400 (invalid_request_error, parameter_missing, field line_items[0], request req_123). The product tax code is missing. (key sk_…)',
  );
  assert.deepEqual(
    [refusal.status, refusal.type, refusal.refusal.code],
    [400, 'invalid_request_error', 'parameter_missing'],
  );
  assert.ok(!refusal.message.includes(secretKey));
  // A refusal is marked, so billing does not tell people to try again; an outage, a lock and a
  // rate limit are not (asking again may work).
  assert.equal(refusal.refused, true);
  assert.deepEqual(
    [400, 402, 404, 408, 409, 429, 500, 502].map((status) => new StripeError(status, 'x').refused),
    [true, true, true, false, false, false, false, false],
  );
});

test('Stripe as billing’s provider, against a stand-in of its API', async () => {
  const seen = [];
  const api = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const url = new URL(request.url, 'http://stand-in');
      seen.push({
        method: request.method,
        path: url.pathname,
        headers: request.headers,
        form: new URLSearchParams(body),
      });
      const answer = (status, value) =>
        response
          .writeHead(status, { 'content-type': 'application/json' })
          .end(JSON.stringify(value));
      const own = `http://127.0.0.1:${api.address().port}`;
      if (url.pathname === '/v1/customers') return answer(200, { id: 'cus_1' });
      if (url.pathname === '/v1/checkout/sessions')
        return answer(200, { id: 'cs_1', url: `${own}/pay/cs_1` });
      if (url.pathname === '/v1/billing_portal/sessions')
        return answer(200, { id: 'bps_1', url: `${own}/portal` });
      if (url.pathname === '/v1/subscriptions/sub_1')
        return answer(200, {
          id: 'sub_1',
          customer: 'cus_1',
          status: 'past_due',
          cancel_at_period_end: false,
          metadata: { organizationId: 'studio', userId: 'ada', plan: 'team' },
          items: {
            data: [
              {
                id: 'si_1',
                current_period_end: 1767225600,
                price: { id: 'price_team_month', recurring: { interval: 'month' } },
              },
            ],
          },
        });
      if (url.pathname === '/v1/prices/price_team_month')
        return answer(200, {
          id: 'price_team_month',
          unit_amount: 1900,
          currency: 'EUR',
          active: true,
          recurring: { interval: 'month' },
        });
      if (url.pathname === '/v1/prices/price_old')
        return answer(200, { id: 'price_old', unit_amount: 900, currency: 'eur', active: false });
      // Checkouts read back: one paid in full, one the person left open.
      const checkout = {
        id: 'cs_test_paid',
        object: 'checkout.session',
        mode: 'payment',
        status: 'complete',
        payment_status: 'paid',
        customer: 'cus_1',
        amount_total: 2000,
        currency: 'eur',
        metadata: {
          organizationId: 'studio',
          userId: 'ada',
          item: 'ai.credits-500',
          quantity: '2',
        },
      };
      if (url.pathname === '/v1/checkout/sessions/cs_test_paid') return answer(200, checkout);
      if (url.pathname === '/v1/checkout/sessions/cs_test_open')
        return answer(200, {
          ...checkout,
          id: 'cs_test_open',
          status: 'open',
          payment_status: 'unpaid',
        });
      answer(404, { error: { type: 'invalid_request_error', message: 'No such thing' } });
    });
  });
  await new Promise((done) => api.listen(0, '127.0.0.1', done));
  const before = { ...process.env };
  let dispose;
  try {
    const runtime = createRuntime({
      plugins: [definePlugin({ id: 'billing-stripe', services: { provider } })],
    });
    dispose = runtime.mount();
    const stripe = runtime.services['billing-stripe'].provider;
    // No keys: not ready, and nothing is sent.
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    assert.equal(stripe.ready(), false);
    Object.assign(process.env, keys, {
      STRIPE_API_URL: `http://127.0.0.1:${api.address().port}`,
    });
    assert.equal(stripe.ready(), true);

    assert.deepEqual(
      await stripe.createCustomer({ organizationId: 'studio', email: 'ada@example.com' }),
      { customer: 'cus_1' },
    );
    const [customer] = seen;
    assert.equal(customer.headers.authorization, `Bearer ${secretKey}`);
    assert.match(customer.headers['idempotency-key'], /^bitakit-customer-[0-9a-f]{32}$/);
    assert.deepEqual(
      [customer.form.get('metadata[organizationId]'), customer.form.get('email')],
      ['studio', 'ada@example.com'],
    );

    const page = await stripe.subscriptionPage({
      customer: 'cus_1',
      organizationId: 'studio',
      userId: 'ada',
      plan: 'team',
      price: 'price_team_month',
      successUrl: 'https://app.example/settings/organization/billing?billing=done',
      cancelUrl: 'https://app.example/settings/organization/billing?billing=canceled',
    });
    assert.match(page.url, /\/pay\/cs_1$/);
    const checkout = seen.at(-1).form;
    assert.deepEqual(
      [
        'mode',
        'customer',
        'line_items[0][price]',
        'client_reference_id',
        'metadata[plan]',
        'subscription_data[metadata][organizationId]',
        'subscription_data[metadata][plan]',
        'success_url',
      ].map((name) => checkout.get(name)),
      [
        'subscription',
        'cus_1',
        'price_team_month',
        'studio',
        'team',
        'studio',
        'team',
        // Stripe fills in the session's id, so billing can read the checkout back on return.
        'https://app.example/settings/organization/billing?billing=done&session={CHECKOUT_SESSION_ID}',
      ],
    );
    await stripe.paymentPage({
      customer: 'cus_1',
      organizationId: 'studio',
      userId: 'ada',
      item: 'ai.credits-500',
      name: '500 AI credits',
      amount: 1000,
      currency: 'eur',
      quantity: 2,
      successUrl: 'https://app.example/a',
      cancelUrl: 'https://app.example/b',
    });
    const payment = seen.at(-1).form;
    assert.deepEqual(
      [
        'mode',
        'line_items[0][price_data][unit_amount]',
        'line_items[0][quantity]',
        'line_items[0][price_data][product_data][name]',
        'metadata[item]',
        'metadata[quantity]',
      ].map((name) => payment.get(name)),
      ['payment', '1000', '2', '500 AI credits', 'ai.credits-500', '2'],
    );
    // The app said nothing about tax: no tax code, and Stripe's own default decides who sells.
    assert.deepEqual(
      ['line_items[0][price_data][product_data][tax_code]', 'managed_payments[enabled]'].map(
        (name) => payment.get(name),
      ),
      [null, null],
    );
    // What the app says in `configOverrides['billing-stripe']` travels with every payment page.
    const saying = createRuntime({
      plugins: [definePlugin({ id: 'billing-stripe', services: { provider } })],
      configOverrides: { 'billing-stripe': { taxCode: 'txcd_10103001', managedPayments: false } },
    });
    const stop = saying.mount();
    try {
      const told = saying.services['billing-stripe'].provider;
      await told.paymentPage({
        organizationId: 'studio',
        userId: 'ada',
        item: 'ai.credits-500',
        name: '500 AI credits',
        amount: 1000,
        currency: 'eur',
        quantity: 1,
        successUrl: 'https://app.example/a',
        cancelUrl: 'https://app.example/b',
      });
      assert.deepEqual(
        ['line_items[0][price_data][product_data][tax_code]', 'managed_payments[enabled]'].map(
          (name) => seen.at(-1).form.get(name),
        ),
        ['txcd_10103001', 'false'],
      );
      await told.subscriptionPage({
        organizationId: 'studio',
        userId: 'ada',
        plan: 'team',
        price: 'price_team_month',
        successUrl: 'https://app.example/a',
        cancelUrl: 'https://app.example/b',
      });
      assert.equal(seen.at(-1).form.get('managed_payments[enabled]'), 'false');
    } finally {
      stop?.();
    }
    // A tax code that is none stops the start, not the first sale.
    assert.throws(
      () =>
        createRuntime({
          plugins: [definePlugin({ id: 'billing-stripe', services: { provider } })],
          configOverrides: { 'billing-stripe': { taxCode: 'saas' } },
        }).mount(),
      /not a Stripe product tax code/,
    );
    assert.match(
      (await stripe.portalPage({ customer: 'cus_1', returnUrl: 'https://app.example/b' })).url,
      /\/portal$/,
    );
    // A plan change: Stripe's confirm page for the subscription's one item and the new price.
    await stripe.planChangePage({
      customer: 'cus_1',
      subscription: 'sub_1',
      price: 'price_team_year',
      returnUrl: 'https://app.example/b?billing=changed',
    });
    const change = seen.at(-1).form;
    assert.deepEqual(
      [
        'flow_data[type]',
        'flow_data[subscription_update_confirm][subscription]',
        'flow_data[subscription_update_confirm][items][0][id]',
        'flow_data[subscription_update_confirm][items][0][price]',
        'flow_data[after_completion][redirect][return_url]',
      ].map((name) => change.get(name)),
      [
        'subscription_update_confirm',
        'sub_1',
        'si_1',
        'price_team_year',
        'https://app.example/b?billing=changed',
      ],
    );
    // Back from paying: the checkout as Stripe has it, never as the browser says.
    assert.deepEqual(await stripe.confirmation('cs_test_paid'), {
      kind: 'payment',
      payment: {
        id: 'cs_test_paid',
        customer: 'cus_1',
        organizationId: 'studio',
        userId: 'ada',
        item: 'ai.credits-500',
        quantity: 2,
        amount: 2000,
        currency: 'eur',
      },
    });
    assert.equal(await stripe.confirmation('cs_test_open'), null);
    assert.equal(await stripe.confirmation('cs_test_unknown'), null);
    assert.equal(await stripe.confirmation('../v1/customers'), null);
    // Prices as Stripe has them; one it does not know or no longer sells is left out.
    assert.deepEqual(await stripe.prices(['price_team_month', 'price_gone', 'price_old']), {
      price_team_month: { amount: 1900, currency: 'eur', interval: 'month' },
    });

    // Notifications: only signed ones, and a subscription is asked for again.
    const event = (type, object) => JSON.stringify({ id: 'evt_1', type, data: { object } });
    const signed = (body) => ({
      body,
      headers: { 'stripe-signature': stripeSignature(body, webhookSecret) },
    });
    const changed = event('customer.subscription.updated', { id: 'sub_1', status: 'active' });
    assert.equal(
      await stripe.notification({ body: changed, headers: { 'stripe-signature': 't=1,v1=00' } }),
      null,
    );
    const update = await stripe.notification(signed(changed));
    assert.deepEqual(update, {
      kind: 'subscription',
      subscription: {
        id: 'sub_1',
        customer: 'cus_1',
        organizationId: 'studio',
        plan: 'team',
        status: 'past_due',
        price: 'price_team_month',
        interval: 'month',
        periodEnd: new Date(1767225600 * 1000),
        cancelAtPeriodEnd: false,
      },
    });
    const completed = (object) =>
      stripe.notification(
        signed(
          event('checkout.session.completed', {
            id: 'cs_9',
            customer: 'cus_1',
            amount_total: 2000,
            currency: 'eur',
            metadata: {
              organizationId: 'studio',
              userId: 'ada',
              item: 'ai.credits-500',
              quantity: '2',
            },
            ...object,
          }),
        ),
      );
    assert.deepEqual(await completed({ mode: 'payment', payment_status: 'paid' }), {
      kind: 'payment',
      payment: {
        id: 'cs_9',
        customer: 'cus_1',
        organizationId: 'studio',
        userId: 'ada',
        item: 'ai.credits-500',
        quantity: 2,
        amount: 2000,
        currency: 'eur',
      },
    });
    assert.deepEqual(await completed({ mode: 'payment', payment_status: 'unpaid' }), {
      kind: 'other',
    });
    assert.equal(
      (await completed({ mode: 'subscription', subscription: 'sub_1' })).subscription.id,
      'sub_1',
    );
    assert.deepEqual(await stripe.notification(signed(event('invoice.paid', { id: 'in_1' }))), {
      kind: 'other',
    });
    // The secret key never travels anywhere but Stripe's authorization header.
    assert.ok(seen.every((call) => !JSON.stringify(call.form.toString()).includes(secretKey)));
  } finally {
    dispose?.();
    process.env = before;
    await new Promise((done) => api.close(done));
  }
});
