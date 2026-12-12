import { findService, getService, serviceKey, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { aiModels, peopleNames } from '@bitakit/ai';
import {
  creditLevels,
  creditLimits,
  creditRefusals,
  creditUnit,
  daysUntil,
  defaultPacks,
  defaultPrice,
  emptyMessage,
  levelOf,
  limitReached,
  limitScopes,
  lowShare,
  manageAiCredits,
  monthOf,
  personLimitMessage,
  placeLimitMessage,
  priceOf,
  renewalDay,
  type AiCreditEntry,
  type AiCredits,
  type AllowHandler,
  type CreditDecision,
  type CreditLevel,
  type CreditLevelEvent,
  type CreditLimitRow,
  type CreditLimits,
  type CreditPack,
  type CreditPlaces,
  type CreditQuestion,
  type CreditState,
  type LevelHandler,
  type PriceHandler,
  type PricedCall,
  type TokenPrice,
} from '../../index.js';

// The organization's credits. The ledger is append-only: credits added (grant, purchase), used
// (one usage entry per model call, keyed by the call) and corrected (adjustment); the balance is
// their sum. What is decided – a call's price, whether a call may run, when credits count as low –
// is a chain: this plugin installs the defaults, others wrap or replace them.

type Sum = { _sum: { amount: number | null } };
type Entry = {
  id: string;
  kind: string;
  amount: number;
  note: string;
  actorId: string;
  createdAt: Date;
};
type Limit = { id: string; scope: string; target: string; credits: number | null };
type Table<T> = {
  findFirst(args: object): Promise<T | null>;
  findMany(args: object): Promise<T[]>;
  create(args: { data: object }): Promise<T>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = {
  aiCredit: Table<Entry> & {
    aggregate(args: object): Promise<Sum>;
    groupBy(args: object): Promise<(Sum & Record<string, string>)[]>;
  };
  aiCreditLimit: Table<Limit>;
};

// Neighbours it works with when the app has them, found by name: none of them is required.
type Purchase = {
  provider: string;
  reference: string;
  organizationId: string;
  item: string;
  quantity: number;
  buyerId: string;
};
const billingStore = serviceKey<{
  ready(): boolean;
  addItem(
    id: string,
    item: { name: string; amount: number; currency: string; max?: number },
    plugin?: string,
  ): () => void;
  onPurchase(listener: (purchase: Purchase) => void | Promise<void>): () => void;
  buy(
    ctx: RequestContext,
    input: { item: string; quantity?: number; path?: string },
  ): Promise<{ url: string }>;
  confirm(ctx: RequestContext, input: { session: string }): Promise<{ handled: boolean }>;
}>('billing.store');
const inboxNotes = serviceKey<{ register(id: string, topic: object): () => void }>('inbox.notes');
const plansBook = serviceKey<{
  register(feature: object, plugin?: string): () => void;
  of(organizationId: string): Promise<{
    plan: { id: string; name: string; features?: Record<string, unknown> };
    isDefault: boolean;
  } | null>;
  value(organizationId: string, feature: string): Promise<unknown>;
}>('plans.plans');

/** The AI assistant's tool list (@bitakit/ai-assistant), when it is installed (an optional neighbour). */
const assistantTools = serviceKey<{ offer(ids: readonly string[]): () => void }>(
  'ai-assistant.tools',
);

const app = 'system:ai-credits';
const toCredits = (amount: number | null | undefined) => (Number(amount) || 0) / creditUnit;
const isUnique = (error: unknown) =>
  /unique|constraint/i.test(
    `${(error as { code?: string })?.code ?? ''} ${(error as Error)?.message ?? ''} ${String(
      (error as { cause?: { message?: string } })?.cause?.message ?? '',
    )}`,
  );

function create({ services, config, events, onStart, onStop }: ServerServiceContext): AiCredits {
  const db = () => getService(services, database).trusted as unknown as Db;
  const tables = () => getService(services, database).trusted;
  const ai = () => getService(services, aiModels);
  const today = (now = Date.now()) => ai().dayOf(now);
  const option = <T>(name: string, fallback: T) => config.plugin.get<T>([name], fallback);
  const packs = (): CreditPack[] => [...option<CreditPack[]>('packs', [...defaultPacks])];
  const page = () => option<string>('page', '/settings/ai-credits');
  const prices: { id: string; handler: PriceHandler }[] = [];
  const allows: { id: string; handler: AllowHandler }[] = [];
  const levels: { id: string; handler: LevelHandler }[] = [];
  const writing = new Set<Promise<unknown>>();
  const granted = new Set<string>();
  const undo: (() => void)[] = [];
  let places: CreditPlaces | null = null;

  const install = <T>(list: { id: string; handler: T }[], id: string, handler: T) => {
    if (list.some((item) => item.id === id))
      throw new Error(`AI credits: "${id}" is installed twice.`);
    const item = { id, handler };
    list.push(item);
    return () => {
      const at = list.indexOf(item);
      if (at >= 0) list.splice(at, 1);
    };
  };
  const organizationOf = (ctx: RequestContext) => {
    const id = ctx.organization?.id;
    if (!id) throw new OperationError('FORBIDDEN', 'Choose an organization first.');
    return id;
  };
  const mayAdd = async (ctx: RequestContext) => (ctx.can ? await ctx.can(manageAiCredits) : false);
  const sum = async (where: object) =>
    toCredits((await db().aiCredit.aggregate({ where, _sum: { amount: true } }))._sum.amount);

  // Decisions --------------------------------------------------------------------------------
  const level = async (state: CreditState): Promise<CreditLevel> => {
    const run = (at: number): Promise<CreditLevel> =>
      at < 0
        ? Promise.resolve('ok')
        : Promise.resolve(levels[at]!.handler(state, () => run(at - 1)));
    try {
      const found = await run(levels.length - 1);
      return creditLevels.includes(found) ? found : 'ok';
    } catch {
      return 'ok';
    }
  };
  const price = async (call: PricedCall) => {
    const run = (at: number): Promise<number> =>
      at < 0 ? Promise.resolve(0) : Promise.resolve(prices[at]!.handler(call, () => run(at - 1)));
    const credits = await run(prices.length - 1);
    return Number.isFinite(credits) && credits > 0 ? Math.min(credits, creditLimits.perEntry) : 0;
  };
  const decide = (question: CreditQuestion) => {
    const run = (at: number): Promise<CreditDecision> =>
      at < 0
        ? Promise.resolve({ ok: true })
        : Promise.resolve(allows[at]!.handler(question, () => run(at - 1)));
    return run(allows.length - 1);
  };

  // Ledger -----------------------------------------------------------------------------------
  const balance = (organizationId: string) => sum({ ownerId: organizationId });
  /** The balance, and what there was right after credits were last added (balance + used since). */
  const state = async (organizationId: string): Promise<CreditState> => {
    const last = await db().aiCredit.findFirst({
      where: { ownerId: organizationId, kind: { not: 'usage' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const [total, since] = await Promise.all([
      balance(organizationId),
      sum({
        ownerId: organizationId,
        kind: 'usage',
        ...(last ? { createdAt: { gt: last.createdAt } } : {}),
      }),
    ]);
    return { organizationId, balance: total, reference: total + Math.abs(since) };
  };
  /** After a charge that made the level worse: announced once per crossing, never breaking the charge. */
  const announce = async (organizationId: string, charged: number) => {
    try {
      if (!levels.length) return;
      const now = await state(organizationId);
      const was = await level({ ...now, balance: now.balance + charged });
      const is = await level(now);
      if (is === 'ok' || creditLevels.indexOf(is) <= creditLevels.indexOf(was)) return;
      const data: CreditLevelEvent = {
        organizationId,
        level: is,
        balance: now.balance,
        reference: now.reference,
      };
      await events.emit(is === 'empty' ? 'ai-credits.empty' : 'ai-credits.low', data);
    } catch (error) {
      console.warn(`[ai-credits] The level was not announced: ${(error as Error).message}`);
    }
  };
  const add: AiCredits['add'] = async (input) => {
    const amount = Math.round(input.credits * creditUnit);
    if (
      !input.organizationId ||
      !Number.isFinite(amount) ||
      amount === 0 ||
      Math.abs(input.credits) > creditLimits.perEntry ||
      (amount < 0 && input.kind !== 'adjustment') ||
      (input.key && input.key.length > 300)
    )
      throw new OperationError(
        'BAD_REQUEST',
        'Credits must be a number other than 0; only an adjustment may take credits away.',
      );
    if (input.key && (await db().aiCredit.findFirst({ where: { onceKey: input.key } })))
      return false;
    const now = Date.now();
    try {
      await db().aiCredit.create({
        data: {
          ownerId: input.organizationId,
          kind: input.kind,
          amount,
          note: (input.note ?? '').slice(0, creditLimits.note),
          actorId: (input.actorId || app).slice(0, 191),
          day: today(now),
          createdAt: new Date(now),
          ...(input.key ? { onceKey: input.key } : {}),
        },
      });
      return true;
    } catch (error) {
      if (input.key && isUnique(error)) return false;
      throw error;
    }
  };
  const charge: AiCredits['charge'] = (call) => {
    const work = (async () => {
      if (!call?.id || !call.ownerId) return false;
      const amount = Math.ceil((await price(call)) * creditUnit);
      if (amount <= 0) return false;
      const key = `call:${call.id}`;
      if (await db().aiCredit.findFirst({ where: { onceKey: key } })) return false;
      try {
        await db().aiCredit.create({
          data: {
            ownerId: call.ownerId,
            kind: 'usage',
            amount: -amount,
            personId: call.personId,
            place: call.place,
            feature: call.feature,
            model: call.model.slice(0, 120),
            onceKey: key,
            actorId: app,
            day: call.day,
            createdAt: call.createdAt,
          },
        });
      } catch (error) {
        if (isUnique(error)) return false;
        throw error;
      }
      await announce(call.ownerId, amount / creditUnit);
      return true;
    })();
    writing.add(work);
    void work.then(
      () => writing.delete(work),
      () => writing.delete(work),
    );
    return work;
  };
  /**
   * The credits an organization gets once. Everyone: the starter credits (the default plan's
   * `ai-credits`, else the app's `starter`). A plan that states its own `ai-credits` grants that
   * amount once more when the organization is on it – each plan once, never on every change.
   */
  const grant = async (organizationId: string) => {
    const book = findService(services, plansBook);
    let credits = option<number>('starter', 0);
    let key = `starter:${organizationId}`;
    let note = 'Starter credits';
    if (book) {
      const membership = await book.of(organizationId);
      const stated = membership?.plan.features?.['ai-credits'];
      if (membership && !membership.isDefault && typeof stated === 'number') {
        credits = stated;
        key = `plan:${membership.plan.id}:${organizationId}`;
        note = `Plan ${membership.plan.name}`;
      } else if (membership?.isDefault)
        credits = Number(await book.value(organizationId, 'ai-credits'));
    }
    if (!(credits > 0) || granted.has(key)) return;
    await add({
      organizationId,
      credits: Math.min(credits, creditLimits.perEntry),
      kind: 'grant',
      note,
      key,
    });
    granted.add(key);
  };

  // Limits -----------------------------------------------------------------------------------
  const limits = async (organizationId: string): Promise<CreditLimits> => {
    const found: CreditLimits = { person: null, people: {}, places: {} };
    for (const row of await db().aiCreditLimit.findMany({ where: { ownerId: organizationId } })) {
      if (row.scope === 'person-default') found.person = row.credits;
      else if (row.scope === 'person') found.people[row.target] = row.credits;
      else if (row.scope === 'place' && row.credits !== null)
        found.places[row.target] = row.credits;
    }
    return found;
  };
  /** A person's own row counts before the default; `null` in it lifts the default. */
  const allowance: AiCredits['allowance'] = async (who) => {
    const { month, from, to, renews } = monthOf(today());
    const usage = { ownerId: who.organizationId, kind: 'usage', day: { gte: from, lte: to } };
    const [found, mine, room] = await Promise.all([
      limits(who.organizationId),
      sum({ ...usage, personId: who.personId }),
      who.place ? sum({ ...usage, place: who.place }) : Promise.resolve(0),
    ]);
    return {
      month,
      renews,
      person: {
        used: Math.abs(mine),
        limit: Object.hasOwn(found.people, who.personId)
          ? (found.people[who.personId] ?? null)
          : found.person,
      },
      place: { used: Math.abs(room), limit: who.place ? (found.places[who.place] ?? null) : null },
    };
  };

  // The defaults, installed first so every other plugin's steps run before them.
  undo.push(
    install(prices, 'ai-credits.table', (call) =>
      priceOf(
        call,
        option<Record<string, TokenPrice>>('prices', {}),
        option<TokenPrice>('price', defaultPrice),
      ),
    ),
    install(allows, 'ai-credits.balance', async (question) =>
      question.balance > 0
        ? { ok: true }
        : {
            ok: false,
            code: creditRefusals.empty,
            message: emptyMessage(await mayAdd(question.ctx)),
          },
    ),
    // The monthly limits before the balance: the person's (never for work without a person),
    // then the place's.
    install(allows, 'ai-credits.limits', async (question, next) => {
      const found = await allowance({
        organizationId: question.ownerId,
        personId: question.personId,
        place: question.place,
      });
      if (!question.personId.startsWith('system:') && limitReached(found.person))
        return {
          ok: false,
          code: creditRefusals.person,
          message: personLimitMessage(renewalDay(found.renews)),
        };
      if (limitReached(found.place))
        return {
          ok: false,
          code: creditRefusals.place,
          message: placeLimitMessage(renewalDay(found.renews), places?.noun),
        };
      return next();
    }),
    install(levels, 'ai-credits.share', (state) =>
      levelOf(state, option<number>('lowShare', lowShare)),
    ),
  );

  const topic = (kind: 'low' | 'empty') => ({
    kind: 'notification-topic',
    label: kind === 'low' ? 'AI credits running low' : 'AI credits used up',
    description:
      kind === 'low'
        ? 'When a fifth or less of the AI credits is left.'
        : 'When AI features stop because the credits are used up.',
    // The group's own words: without them the settings page would title it "ai-credits".
    sectionLabel: 'AI credits',
    sectionDescription: "When the organization's AI credits run low or are used up.",
    sectionHref: '/settings/ai-credits',
    defaults: ['app', 'email'],
    tone: kind === 'low' ? 'warning' : 'error',
    on: { event: `ai-credits.${kind}` },
    build(fact: { data?: unknown }) {
      const data = fact.data as CreditLevelEvent | undefined;
      if (!data?.organizationId) return null;
      return {
        organizationId: data.organizationId,
        recipients: 'organization-managers',
        title:
          kind === 'low'
            ? { text: "The organization's AI credits are running low", key: 'ai-credits.notes.low' }
            : { text: "The organization's AI credits are used up", key: 'ai-credits.notes.empty' },
        body:
          kind === 'low'
            ? {
                text: 'Add credits so the AI features keep working.',
                key: 'ai-credits.notes.lowText',
              }
            : {
                text: 'AI features stop until credits are added.',
                key: 'ai-credits.notes.emptyText',
              },
        link: page(),
        tone: kind === 'low' ? 'warning' : 'error',
        groupKey: `ai-credits.${kind}`,
      };
    },
  });

  const service: AiCredits = {
    onPrice: (id, handler) => install(prices, id, handler),
    onAllow: (id, handler) => install(allows, id, handler),
    onLevel: (id, handler) => install(levels, id, handler),
    addPlaces(source) {
      if (places) throw new Error('AI credits: the places are named twice.');
      places = source;
      return () => {
        if (places === source) places = null;
      };
    },
    price,
    level,
    balance,
    state,
    add,
    charge,
    async admit(question, ctx) {
      await grant(question.ownerId);
      const decision = await decide({
        ...question,
        ctx,
        balance: await balance(question.ownerId),
      });
      if (!decision.ok)
        throw new OperationError('FORBIDDEN', decision.message, { reason: decision.code });
    },
    limits,
    allowance,
    async meter(ctx, input = {}) {
      const organizationId = organizationOf(ctx);
      const personId = ctx.user?.id;
      if (!personId) throw new OperationError('UNAUTHORIZED', 'Sign in first.');
      await grant(organizationId);
      const [allowed, now] = await Promise.all([
        allowance({ organizationId, personId, place: input.place ?? '' }),
        state(organizationId),
      ]);
      const left =
        now.balance <= 0 ? 0 : now.reference > 0 ? Math.min(1, now.balance / now.reference) : 1;
      return {
        ...allowed,
        organization: { left: Math.round(left * 100) / 100, level: await level(now) },
      };
    },
    async overview(ctx) {
      const organizationId = organizationOf(ctx);
      // The credits it gets once show before its first call, never as "used up".
      await grant(organizationId);
      const day = today();
      const { month, from, to } = monthOf(day);
      const days = daysUntil(day, 30);
      const usage = { ownerId: organizationId, kind: 'usage' };
      const [canManage, now, perDay, usedToday, usedThisMonth, rows] = await Promise.all([
        mayAdd(ctx),
        state(organizationId),
        db().aiCredit.groupBy({
          by: ['day'],
          where: { ...usage, day: { gte: days[0], lte: days[days.length - 1] } },
          _sum: { amount: true },
        }),
        sum({ ...usage, day }),
        sum({ ...usage, day: { gte: from, lte: to } }),
        db().aiCredit.findMany({
          where: { ownerId: organizationId, kind: { not: 'usage' } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: creditLimits.entries,
        }),
      ]);
      const actors = [
        ...new Set(rows.map((row) => row.actorId).filter((id) => id && !id.startsWith('system:'))),
      ];
      const names = await peopleNames(services, organizationId, actors, tables()).catch(
        () => new Map<string, { name: string; image: string | null }>(),
      );
      const used = new Map(perDay.map((row) => [row.day!, Math.abs(toCredits(row._sum.amount))]));
      return {
        balance: now.balance,
        level: await level(now),
        reference: now.reference,
        usedToday: Math.abs(usedToday),
        usedThisMonth: Math.abs(usedThisMonth),
        month,
        usage: days.map((item) => ({ day: item, credits: used.get(item) ?? 0 })),
        entries: rows.map(
          (row): AiCreditEntry => ({
            id: row.id,
            kind: row.kind as AiCreditEntry['kind'],
            credits: toCredits(row.amount),
            note: row.note,
            actor: row.actorId.startsWith('system:')
              ? null
              : {
                  id: row.actorId,
                  name: names.get(row.actorId)?.name ?? '',
                  image: names.get(row.actorId)?.image ?? null,
                },
            createdAt: row.createdAt.toISOString(),
          }),
        ),
        canManage,
      };
    },
    async limitsOverview(ctx) {
      const organizationId = organizationOf(ctx);
      const { month, from, to, renews } = monthOf(today());
      const usage = { ownerId: organizationId, kind: 'usage', day: { gte: from, lte: to } };
      const [found, perPerson, perPlace, members, named] = await Promise.all([
        limits(organizationId),
        db().aiCredit.groupBy({ by: ['personId'], where: usage, _sum: { amount: true } }),
        db().aiCredit.groupBy({
          by: ['place'],
          where: { ...usage, place: { not: '' } },
          _sum: { amount: true },
        }),
        peopleNames(services, organizationId, undefined, tables()).catch(
          () => new Map<string, { name: string; image: string | null }>(),
        ),
        places ? places.list(organizationId).catch(() => []) : Promise.resolve([]),
      ]);
      const usedBy = new Map(
        perPerson.map((row) => [row.personId!, Math.abs(toCredits(row._sum.amount))]),
      );
      const usedIn = new Map(
        perPlace.map((row) => [row.place!, Math.abs(toCredits(row._sum.amount))]),
      );
      const byUse = (a: CreditLimitRow, b: CreditLimitRow) =>
        b.used - a.used || a.name.localeCompare(b.name);
      const ids = [...new Set([...members.keys(), ...usedBy.keys()])]
        .filter((id) => id && !id.startsWith('system:'))
        .slice(0, creditLimits.listed);
      const people = ids
        .map((id): CreditLimitRow => {
          const own = Object.hasOwn(found.people, id);
          return {
            id,
            name: members.get(id)?.name ?? '',
            image: members.get(id)?.image ?? null,
            used: usedBy.get(id) ?? 0,
            limit: own ? (found.people[id] ?? null) : found.person,
            own,
          };
        })
        .sort(byUse);
      const placeNames = new Map(named.map((place) => [place.id, place.name]));
      const placeIds = places
        ? [...new Set([...placeNames.keys(), ...usedIn.keys(), ...Object.keys(found.places)])]
        : [];
      return {
        month,
        renews,
        person: found.person,
        people,
        places: placeIds
          .slice(0, creditLimits.listed)
          .map(
            (id): CreditLimitRow => ({
              id,
              name: placeNames.get(id) ?? id,
              image: null,
              used: usedIn.get(id) ?? 0,
              limit: found.places[id] ?? null,
              own: id in found.places,
            }),
          )
          .sort(byUse),
        placeLabel: places?.label ?? '',
        placeNoun: places?.noun ?? '',
      };
    },
    async setLimit(ctx, input) {
      const organizationId = organizationOf(ctx);
      const scope = limitScopes.find((item) => item === input.scope);
      const target = scope === 'person-default' ? '' : (input.target ?? '');
      const credits = input.credits;
      const amount =
        typeof credits === 'number' &&
        Number.isInteger(credits) &&
        credits >= 0 &&
        credits <= creditLimits.monthly
          ? credits
          : undefined;
      if (
        !scope ||
        (scope !== 'person-default' && (!target || target.length > 191)) ||
        (amount === undefined && credits !== null && !(credits === 'default' && scope === 'person'))
      )
        throw new OperationError(
          'BAD_REQUEST',
          'A limit is a whole number of credits per month, or nothing.',
        );
      if (
        scope === 'person' &&
        !(await peopleNames(services, organizationId, [target], tables())).has(target)
      )
        throw new OperationError('NOT_FOUND', 'This person is not a member of the organization.');
      if (
        scope === 'place' &&
        !(await places?.list(organizationId))?.some((place) => place.id === target)
      )
        throw new OperationError('NOT_FOUND', 'This place is not known.');
      const where = { ownerId: organizationId, scope, target };
      if (credits === 'default' || (credits === null && scope !== 'person'))
        await db().aiCreditLimit.deleteMany({ where });
      else {
        const data = { credits: amount ?? null, changedBy: ctx.user?.id ?? '' };
        const updated = await db().aiCreditLimit.updateMany({ where, data });
        if (!updated.count)
          try {
            await db().aiCreditLimit.create({ data: { ...where, ...data } });
          } catch (error) {
            // Set by someone else a moment ago: this one counts.
            if (!isUnique(error)) throw error;
            await db().aiCreditLimit.updateMany({ where, data });
          }
      }
      return limits(organizationId);
    },
    packs: () => ({ available: !!findService(services, billingStore)?.ready(), packs: packs() }),
    async buy(ctx, input) {
      organizationOf(ctx);
      const store = findService(services, billingStore);
      if (!store?.ready())
        throw new OperationError('CONFLICT', 'Buying credits is not set up in this app.', {
          reason: 'AI_CREDITS_NO_SALE',
        });
      if (!packs().some((pack) => pack.id === input.pack))
        throw new OperationError('BAD_REQUEST', 'There is no such pack.', {
          reason: 'AI_CREDITS_NO_PACK',
        });
      return store.buy(ctx, { item: `ai-credits.${input.pack}`, path: page() });
    },
    async confirm(ctx, input) {
      organizationOf(ctx);
      const store = findService(services, billingStore);
      return store ? store.confirm(ctx, input) : { handled: false };
    },
    async idle() {
      while (writing.size) await Promise.allSettled([...writing]);
    },
  };

  // Before and after every model call, and the neighbours the app has, once every service exists.
  onStart(() => {
    const models = ai();
    undo.push(
      models.addGate({ id: 'ai-credits', check: (question, ctx) => service.admit(question, ctx) }),
      models.onUsed(async (call) => {
        await charge(call);
      }),
    );
    const store = findService(services, billingStore);
    if (store) {
      for (const pack of packs())
        undo.push(
          store.addItem(
            `ai-credits.${pack.id}`,
            {
              name: `${pack.credits.toLocaleString('en')} AI credits`,
              amount: pack.amount,
              currency: pack.currency,
            },
            'ai-credits',
          ),
        );
      // Bought credits arrive once per payment (its provider and reference stay when billing asks again).
      undo.push(
        store.onPurchase(async (purchase) => {
          const pack = packs().find((item) => `ai-credits.${item.id}` === purchase.item);
          if (!pack) return;
          await add({
            organizationId: purchase.organizationId,
            credits: pack.credits * purchase.quantity,
            kind: 'purchase',
            actorId: purchase.buyerId,
            key: `purchase:${purchase.provider}:${purchase.reference}`,
          });
        }),
      );
    }
    // The assistant may answer "how many credits are left?" (as the person: their access decides).
    const tools = findService(services, assistantTools);
    if (tools) undo.push(tools.offer(['ai-credits.overview', 'ai-credits.meter']));
    const notes = findService(services, inboxNotes);
    if (notes)
      for (const kind of ['low', 'empty'] as const)
        undo.push(notes.register(`ai-credits.${kind}`, topic(kind)));
    const book = findService(services, plansBook);
    if (book)
      undo.push(
        book.register(
          {
            id: 'ai-credits',
            kind: 'number',
            label: 'AI credits',
            description: 'Credits the organization gets once on this plan.',
            default: () => option<number>('starter', 0),
          },
          'ai-credits',
        ),
      );
  });
  onStop(() => {
    for (const item of undo.splice(0).reverse()) item();
  });
  return service;
}

export default defineService(create as never, {
  requires: ['data.database', 'ai.models'],
}) as ReturnType<typeof defineService<AiCredits>>;
