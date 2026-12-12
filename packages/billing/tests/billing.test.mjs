import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRuntime, definePlugin } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { defineDatabase } from '@bitakit/data/server';
import plans from '../../plans/dist/server/services/plans.js';
import {
  billingProvider,
  defineBillingItem,
  discoverBillingItems,
  formatMoney,
} from '../dist/index.js';
import store from '../dist/server/services/store.js';

const here = dirname(fileURLToPath(import.meta.url));
const person = (user, organization, can = true) =>
  Object.freeze({
    requestId: 'test',
    signal: new AbortController().signal,
    user: { id: user, name: user, email: `${user}@example.com` },
    organization: { id: organization },
    member: null,
    can: async () => can,
  });
const set = {
  default: 'free',
  plans: [
    { id: 'free', name: 'Free', features: { notes: 3 } },
    {
      id: 'team',
      name: 'Team',
      summary: 'For a team.',
      features: { notes: 0 },
      prices: { month: 'price_team_month', year: 'price_team_year' },
    },
    { id: 'big', name: 'Enterprise', contact: 'sales@example.com', features: { notes: 0 } },
    { id: 'special', name: 'Special', custom: true, features: { notes: 0 } },
  ],
  organizations: { agency: 'special' },
};
const amounts = {
  price_team_month: { amount: 1900, currency: 'eur', interval: 'month' },
  price_team_year: { amount: 19000, currency: 'eur', interval: 'year' },
};
const reason = (code, status) => (error) => error.reason === code && error.status === status;

test('the package ships its tables and its file kind; an item is named by its file', async () => {
  const model = await readFile(resolve(here, '../dist/server/models/billing.zmodel'), 'utf8');
  for (const table of ['BillingCustomer', 'BillingSubscription', 'BillingPurchase'])
    assert.match(model, new RegExp(`model ${table} \\{[^}]*@@owner\\(ownerId\\)`));
  const { default: discovery } = await import('../discovery.mjs');
  assert.deepEqual(
    discovery().map((kind) => [kind.name, kind.runtime, kind.from]),
    [['billing-items', 'server', '@bitakit/billing']],
  );
  const item = defineBillingItem({ name: '500 AI credits', amount: 1000, currency: 'eur' });
  assert.deepEqual(
    discoverBillingItems([{ path: 'credits-500', value: item }], 'ai').map((found) => [
      found.id,
      found.plugin,
    ]),
    [['ai.credits-500', 'ai']],
  );
  assert.equal(formatMoney(1900, 'eur', 'en'), '€19');
  assert.equal(formatMoney(1950, 'usd', 'en'), '$19.50');
  assert.equal(formatMoney(500, 'jpy', 'en'), '¥500');
});

test('a plan is paid through the provider and follows its signed notifications only', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-billing-'));
  let dispose;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'billing-test',
        type: 'module',
        bitakit: { id: 'billing-test', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    for (const [from, name] of [
      ['../../plans/src/server/models/plans.zmodel', 'plans.zmodel'],
      ['../src/server/models/billing.zmodel', 'billing.zmodel'],
    ])
      await cp(resolve(here, from), join(root, 'src/server/models', name));
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');

    // A stand-in provider: its keys can be "set", it records what billing asked, and it "signs"
    // a notification by passing it on.
    let keys = false;
    let signed = true;
    const calls = [];
    const confirmations = {};
    const failing = { pay: null };
    const provider = {
      id: 'fake',
      ready: () => keys,
      async createCustomer(input) {
        calls.push(['customer', input.organizationId, input.email]);
        return { customer: `cus_${input.organizationId}` };
      },
      async subscriptionPage(input) {
        calls.push(['subscribe', input]);
        return { url: 'https://pay.example/subscribe' };
      },
      async paymentPage(input) {
        calls.push(['pay', input]);
        if (failing.pay) throw failing.pay;
        return { url: 'https://pay.example/pay' };
      },
      async portalPage(input) {
        calls.push(['portal', input]);
        return { url: 'https://pay.example/portal' };
      },
      async planChangePage(input) {
        calls.push(['change', input]);
        return { url: 'https://pay.example/change' };
      },
      async confirmation(session) {
        return confirmations[session] ?? null;
      },
      async prices(ids) {
        calls.push(['prices', [...ids].sort()]);
        return Object.fromEntries(ids.filter((id) => amounts[id]).map((id) => [id, amounts[id]]));
      },
      async notification({ body }) {
        if (!signed) return null;
        const notification = JSON.parse(body);
        if (notification.subscription?.periodEnd)
          notification.subscription.periodEnd = new Date(notification.subscription.periodEnd);
        return notification;
      },
    };
    const runtime = createRuntime({
      plugins: [
        definePlugin({
          id: 'host',
          services: {
            database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
          },
        }),
        definePlugin({ id: 'plans', services: { plans } }),
        definePlugin({ id: 'billing', services: { store } }),
        definePlugin({
          id: 'pay',
          services: { provider: defineService(() => provider, { provides: billingProvider }) },
        }),
      ],
      configOverrides: { plans: { set }, billing: { address: 'https://app.example' } },
    });
    dispose = runtime.mount();
    const billing = runtime.services.billing.store;
    const book = runtime.services.plans.plans;
    const data = runtime.services.host.database;
    book.register({ id: 'notes', kind: 'number', ceiling: true, label: 'Notes', default: 0 });
    const ada = person('ada', 'studio');
    const notice = (value) =>
      billing.receive({ body: JSON.stringify(value), headers: { 'x-signature': 'yes' } });
    const subscription = (over = {}) => ({
      kind: 'subscription',
      subscription: {
        id: 'sub_1',
        customer: 'cus_studio',
        organizationId: null,
        plan: 'team',
        status: 'active',
        price: 'price_team_year',
        interval: 'year',
        periodEnd: '2027-01-01T00:00:00.000Z',
        cancelAtPeriodEnd: false,
        ...over,
      },
    });

    // Without the provider's keys: the plan only, and no payment starts.
    let state = await billing.state(ada);
    assert.deepEqual(
      [state.ready, state.plan.id, state.plan.isDefault, state.subscription, state.offers],
      [false, 'free', true, null, []],
    );
    await assert.rejects(
      billing.checkout(ada, { plan: 'team', interval: 'month' }),
      reason('BILLING_OFF', 409),
    );

    // With them: the plans on offer (never a custom one), at the provider's prices, read once.
    keys = true;
    state = await billing.state(ada);
    assert.deepEqual(
      state.offers.map((offer) => [offer.id, offer.free, offer.prices, offer.contact]),
      [
        ['free', true, {}, ''],
        [
          'team',
          false,
          {
            month: { amount: 1900, currency: 'eur' },
            year: { amount: 19000, currency: 'eur' },
          },
          '',
        ],
        ['big', false, {}, 'sales@example.com'],
      ],
    );
    assert.deepEqual(state.offers[1].features, [
      { id: 'notes', kind: 'number', label: 'Notes', value: 0, unlimited: true },
    ]);
    await billing.state(ada);
    assert.equal(calls.filter(([kind]) => kind === 'prices').length, 1);
    assert.equal(state.canManage, true);
    assert.equal((await billing.state(person('bo', 'studio', false))).canManage, false);

    // Paying starts at the provider; the customer is made once; nothing changes before it confirms.
    assert.deepEqual(await billing.checkout(ada, { plan: 'team', interval: 'year' }), {
      url: 'https://pay.example/subscribe',
    });
    await billing.checkout(ada, { plan: 'team', interval: 'month' });
    assert.deepEqual(
      calls.filter(([kind]) => kind === 'customer'),
      [['customer', 'studio', 'ada@example.com']],
    );
    const started = calls.find(([kind]) => kind === 'subscribe')[1];
    assert.deepEqual(
      [started.customer, started.organizationId, started.userId, started.plan, started.price],
      ['cus_studio', 'studio', 'ada', 'team', 'price_team_year'],
    );
    assert.equal(started.successUrl, 'https://app.example/settings/billing?billing=done');
    assert.equal(started.cancelUrl, 'https://app.example/settings/billing?billing=canceled');
    for (const plan of ['free', 'big', 'special', 'gone'])
      await assert.rejects(
        billing.checkout(ada, { plan, interval: 'month' }),
        reason('BILLING_NO_PRICE', 400),
        plan,
      );
    assert.equal((await book.of('studio')).plan.id, 'free');

    // A notification the provider did not sign changes nothing.
    signed = false;
    await assert.rejects(notice(subscription()), reason('BILLING_SIGNATURE', 400));
    signed = true;
    // Signed: the plan its price belongs to, for the organization the customer belongs to.
    assert.deepEqual(await notice(subscription()), { handled: true });
    assert.equal((await book.of('studio')).plan.id, 'team');
    state = await billing.state(ada);
    assert.deepEqual(state.subscription, {
      status: 'active',
      plan: 'team',
      interval: 'year',
      periodEnd: '2027-01-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
    });
    assert.deepEqual([state.plan.id, state.plan.isDefault, state.customer], ['team', false, true]);
    await assert.rejects(
      billing.checkout(ada, { plan: 'team', interval: 'month' }),
      reason('BILLING_ALREADY_SUBSCRIBED', 409),
    );
    // Switching: the provider's confirm page for the new price; the price it pays already is refused.
    assert.deepEqual(await billing.change(ada, { plan: 'team', interval: 'month' }), {
      url: 'https://pay.example/change',
    });
    assert.deepEqual(calls.find(([kind]) => kind === 'change')[1], {
      customer: 'cus_studio',
      subscription: 'sub_1',
      price: 'price_team_month',
      returnUrl: 'https://app.example/settings/billing?billing=changed',
    });
    await assert.rejects(
      billing.change(ada, { plan: 'team', interval: 'year' }),
      reason('BILLING_SAME_PLAN', 409),
    );
    await assert.rejects(
      billing.change(ada, { plan: 'big', interval: 'month' }),
      reason('BILLING_NO_PRICE', 400),
    );
    await assert.rejects(
      billing.change(person('cy', 'elsewhere'), { plan: 'team', interval: 'month' }),
      reason('BILLING_NO_SUBSCRIPTION', 409),
    );
    // Another organization sees none of it.
    const other = data.as(person('cy', 'elsewhere'));
    assert.deepEqual(await other.billingSubscription.findMany(), []);
    assert.deepEqual(await other.billingCustomer.findMany(), []);
    assert.equal((await book.of('elsewhere')).plan.id, 'free');

    // A failed payment keeps the plan while the provider tries again; a price no plan names keeps it too.
    await notice(subscription({ status: 'past_due' }));
    assert.equal((await book.of('studio')).plan.id, 'team');
    await notice(subscription({ price: 'price_by_hand' }));
    assert.equal((await book.of('studio')).plan.id, 'team');
    // Ended: back to the default plan, and a new subscription may start.
    await notice(subscription({ status: 'canceled' }));
    assert.equal((await book.of('studio')).plan.id, 'free');
    assert.equal((await billing.state(ada)).subscription, null);
    assert.equal(await billing.paidPlan('studio'), null);
    // A plan an admin set for an organization stays, whatever it pays for.
    await notice(subscription({ id: 'sub_2', customer: 'cus_agency', organizationId: 'agency' }));
    assert.equal(await billing.paidPlan('agency'), 'team');
    assert.equal((await book.of('agency')).plan.id, 'special');
    // A customer this app does not know: ignored.
    assert.deepEqual(await notice(subscription({ id: 'sub_3', customer: 'cus_unknown' })), {
      handled: false,
    });
    assert.deepEqual(await notice({ kind: 'other' }), { handled: false });

    // The provider's own billing page: only for an organization that is a customer.
    assert.deepEqual(await billing.portal(ada), { url: 'https://pay.example/portal' });
    assert.deepEqual(calls.find(([kind]) => kind === 'portal')[1], {
      customer: 'cus_studio',
      returnUrl: 'https://app.example/settings/billing',
    });
    await assert.rejects(
      billing.portal(person('cy', 'elsewhere')),
      reason('BILLING_NO_CUSTOMER', 404),
    );

    // Things bought once: declared by a plugin, paid at the provider, recorded once at their price.
    const release = billing.addItem(
      'ai.credits-500',
      { name: '500 AI credits', amount: 1000, currency: 'EUR', max: 5 },
      'ai',
    );
    assert.throws(
      () => billing.addItem('ai.credits-500', { name: 'Again', amount: 1, currency: 'eur' }, 'x'),
      /declared twice \(ai and x\)/,
    );
    assert.throws(
      () => billing.addItem('ai.free', { name: 'Free', amount: 0, currency: 'eur' }),
      /smallest unit/,
    );
    await billing.buy(ada, { item: 'ai.credits-500', quantity: 2, path: '/settings/ai' });
    const paying = calls.find(([kind]) => kind === 'pay')[1];
    assert.deepEqual(
      [
        paying.item,
        paying.name,
        paying.amount,
        paying.currency,
        paying.quantity,
        paying.successUrl,
      ],
      [
        'ai.credits-500',
        '500 AI credits',
        1000,
        'eur',
        2,
        'https://app.example/settings/ai?billing=paid',
      ],
    );
    await assert.rejects(
      billing.buy(ada, { item: 'ai.nothing' }),
      reason('BILLING_UNKNOWN_ITEM', 400),
    );
    // The provider is down: try again. The provider refused the request: trying again is no help.
    failing.pay = new Error('socket hang up');
    await assert.rejects(
      billing.buy(ada, { item: 'ai.credits-500' }),
      (error) =>
        reason('BILLING_PROVIDER', 503)(error) && /Try again in a moment/.test(error.message),
    );
    failing.pay = Object.assign(new Error('the product tax code is missing'), { refused: true });
    await assert.rejects(
      billing.buy(ada, { item: 'ai.credits-500' }),
      (error) =>
        reason('BILLING_REFUSED', 409)(error) &&
        /Trying again will not help/.test(error.message) &&
        !/tax code/.test(error.message),
    );
    failing.pay = null;
    await assert.rejects(
      billing.buy(ada, { item: 'ai.credits-500', quantity: 6 }),
      reason('BILLING_UNKNOWN_ITEM', 400),
    );
    const heard = [];
    let fail = false;
    billing.onPurchase((purchase) => {
      if (fail) throw new Error('listener failed');
      heard.push([purchase.reference, purchase.organizationId, purchase.quantity]);
    });
    const payment = (over = {}) => ({
      kind: 'payment',
      payment: {
        id: 'cs_1',
        customer: 'cus_studio',
        organizationId: 'studio',
        userId: 'ada',
        item: 'ai.credits-500',
        quantity: 2,
        amount: 2000,
        currency: 'eur',
        ...over,
      },
    });
    assert.deepEqual(await notice(payment()), { handled: true });
    assert.deepEqual(await notice(payment()), { handled: true });
    assert.deepEqual(heard, [['cs_1', 'studio', 2]]);
    for (const wrong of [
      { id: 'cs_2', amount: 1 },
      { id: 'cs_2', currency: 'usd' },
      { id: 'cs_2', quantity: 9, amount: 9000 },
    ])
      assert.deepEqual(await notice(payment(wrong)), { handled: false });
    // A listener that fails: not recorded, so the provider's next try runs it again.
    fail = true;
    await assert.rejects(notice(payment({ id: 'cs_3' })), /listener failed/);
    fail = false;
    assert.deepEqual(await notice(payment({ id: 'cs_3' })), { handled: true });
    assert.deepEqual(
      (await billing.purchases('studio')).map((purchase) => purchase.reference),
      ['cs_3', 'cs_1'],
    );
    assert.deepEqual(await billing.purchases('elsewhere'), []);
    // Back from paying: the checkout as the provider has it, recorded for its own organization only;
    // the notification that follows finds it recorded.
    confirmations.cs_back = payment({ id: 'cs_back' });
    assert.deepEqual(await billing.confirm(person('cy', 'elsewhere'), { session: 'cs_back' }), {
      handled: false,
    });
    assert.deepEqual(await billing.confirm(ada, { session: 'cs_back' }), { handled: true });
    assert.deepEqual(await notice(payment({ id: 'cs_back' })), { handled: true });
    assert.deepEqual(heard.at(-1), ['cs_back', 'studio', 2]);
    assert.equal(heard.filter(([reference]) => reference === 'cs_back').length, 1);
    assert.deepEqual(await billing.confirm(ada, { session: 'cs_nothing' }), { handled: false });
    release();
    assert.deepEqual(billing.items(), []);
  } finally {
    dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});

test('every text of the screen is in the English and the German catalog', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const here = new URL('..', import.meta.url);
  const source = (
    await Promise.all(
      (await readdir(new URL('src/ui', here), { recursive: true }))
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => readFile(new URL(`src/ui/${file}`, here), 'utf8')),
    )
  ).join('\n');
  const used = new Set(
    [...source.matchAll(/\bt\(\s*['"`]billing\.([\w.]+)['"`]/g)].map((match) => match[1]),
  );
  assert.ok(used.size > 30, 'the screen asks for its texts by key');
  // The catalogs as dotted keys (`settings.title` is the section's name in Settings).
  const flat = (words, prefix = '') =>
    Object.entries(words).flatMap(([key, value]) =>
      typeof value === 'string' ? [[prefix + key, value]] : flat(value, `${prefix}${key}.`),
    );
  const catalog = async (language) =>
    Object.fromEntries(
      flat(JSON.parse(await readFile(new URL(`locales/${language}.json`, here), 'utf8')).billing),
    );
  const [en, de] = [await catalog('en'), await catalog('de')];
  assert.deepEqual(Object.keys(de), Object.keys(en));
  assert.deepEqual(
    [...used].filter((key) => !en[key]),
    [],
  );
  // The same placeholders in both languages, and the English catalog says what the code says.
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const key of Object.keys(en)) assert.deepEqual(holes(de[key]), holes(en[key]), key);
  const settings = (await readFile(new URL('src/settings.ts', here), 'utf8')).replaceAll('"', "'");
  assert.ok(settings.includes(`title: '${en['settings.title']}'`), 'the section’s English name');
  assert.deepEqual(
    [en.title, de.title, de['settings.title']],
    ['Plan and billing', 'Plan und Abrechnung', 'Plan und Abrechnung'],
  );
});
