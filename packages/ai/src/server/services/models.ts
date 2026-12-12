import { createOpenAI } from '@ai-sdk/openai';
import { findService, getService, serviceKey, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { generateText } from 'ai';
import {
  chooseModel,
  dayOf,
  peopleNames,
  offeredModels,
  tokensOf,
  usagePeriod,
  usageSeries,
  type AiCallRecord,
  type AiConnection,
  type AiGate,
  type AiModelChoice,
  type AiModels,
  type AiPlaces,
  type AiProvider,
  type AiQuestion,
  type AiUsageSum,
} from '../../index.js';

// The app's model connection and the record of every call. Keys come from the server's
// environment on every call and never leave it: not to the browser, not into a log.

type Sums = { _count: { _all: number }; _sum: Record<string, number | null> };
type Grouped = Sums & Record<string, string>;
type Db = {
  aiCall: {
    create(args: { data: object }): Promise<AiCallRecord>;
    aggregate(args: object): Promise<Sums>;
    groupBy(args: object): Promise<Grouped[]>;
  };
};
type Link = { provider: AiProvider; key: string; url: string | undefined };

const settingsStore = serviceKey<{
  values(
    scope: 'organization',
    ownerIds: readonly string[],
    keys: readonly string[],
  ): Promise<Map<string, Record<string, unknown>>>;
}>('server-settings.store');

const builtInDefault: Record<AiProvider, string> = {
  openrouter: 'anthropic/claude-sonnet-5.5',
  openai: 'gpt-5.4-mini',
};
/** Another address only for a stand-in on this machine (tests, local trials). */
const localAddress = (value: string | undefined) => {
  const url = value?.trim().replace(/\/+$/, '');
  return url && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url) ? url : undefined;
};
const refuse = (code: 'CONFLICT' | 'SERVICE_UNAVAILABLE', reason: string, message: string) =>
  new OperationError(code, message, { reason });
const sumOf = (row: Sums): AiUsageSum => ({
  calls: row._count._all,
  inputTokens: row._sum.inputTokens ?? 0,
  outputTokens: row._sum.outputTokens ?? 0,
});
const byTokens = (a: AiUsageSum, b: AiUsageSum) =>
  b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens) || b.calls - a.calls;
const listed = 500;

/** The AI assistant's tool list (@bitakit/ai-assistant), when it is installed (an optional neighbour). */
const assistantTools = serviceKey<{ offer(ids: readonly string[]): () => void }>(
  'ai-assistant.tools',
);

function create({ services, config, onStart, onStop }: ServerServiceContext): AiModels {
  let withdraw: (() => void) | undefined;
  // The assistant may look up the organization's AI usage (as the person: their access decides).
  onStart(() => {
    withdraw = findService(services, assistantTools)?.offer(['ai.usage']);
  });
  onStop(() => withdraw?.());
  const trusted = () => getService(services, database).trusted as unknown as Db;
  const zone = () => config.plugin.get<string>(['zone'], 'UTC');
  const gates: AiGate[] = [];
  const listeners = new Set<(call: AiCallRecord) => void | Promise<void>>();
  const recent = new Map<string, number[]>();
  let places: AiPlaces | null = null;

  const link = (): Link | null => {
    const openrouter = process.env.OPENROUTER_API_KEY?.trim();
    if (openrouter)
      return {
        provider: 'openrouter',
        key: openrouter,
        url: localAddress(process.env.OPENROUTER_API_URL) ?? 'https://openrouter.ai/api/v1',
      };
    const openai = process.env.OPENAI_API_KEY?.trim();
    if (openai)
      return { provider: 'openai', key: openai, url: localAddress(process.env.OPENAI_API_URL) };
    return null;
  };
  const connection = (): AiConnection | null => {
    const found = link();
    if (!found) return null;
    const fallback =
      process.env.AI_MODEL?.trim() ||
      config.plugin.get<string>(['default'], '') ||
      builtInDefault[found.provider];
    const models = config.plugin.get<AiModelChoice[]>(['models'], []);
    return {
      provider: found.provider,
      models: models.length ? models : [{ id: fallback, label: fallback }],
      default: fallback,
    };
  };
  const offer = async (ownerId: string) => {
    const app = connection();
    if (!app) return { models: [], default: '' };
    const store = findService(services, settingsStore);
    const stored = store
      ? ((await store.values('organization', [ownerId], ['ai.models', 'ai.defaultModel'])).get(
          ownerId,
        ) ?? {})
      : {};
    const models = offeredModels(app.models, stored['ai.models']);
    return {
      models,
      default: chooseModel({
        organizationDefault: stored['ai.defaultModel'],
        appDefault: app.default,
        offered: models,
      }),
    };
  };

  let client: { link: Link; make: ReturnType<typeof createOpenAI> } | null = null;
  const languageModel = (found: Link, name: string) => {
    if (client?.link.key !== found.key || client.link.url !== found.url)
      client = {
        link: found,
        make: createOpenAI({
          apiKey: found.key,
          baseURL: found.url,
          headers:
            found.provider === 'openrouter'
              ? { 'X-Title': config.plugin.get<string>(['appName'], 'BitaKit app') }
              : undefined,
        }),
      };
    // Chat completions: what OpenRouter speaks for every model, and OpenAI too.
    return client.make.chat(name);
  };

  const organizationOf = (ctx: RequestContext) => {
    const id = ctx.organization?.id;
    if (!id) throw new OperationError('FORBIDDEN', 'Choose an organization first.');
    return id;
  };
  const rate = (personId: string) => {
    const perMinute = config.plugin.get<number>(['perMinute'], 20);
    if (!(perMinute > 0)) return;
    const now = Date.now();
    const calls = (recent.get(personId) ?? []).filter((at) => now - at < 60_000);
    if (calls.length >= perMinute)
      throw new OperationError('TOO_MANY_REQUESTS', 'Too many AI requests. Wait a moment.', {
        reason: 'AI_RATE_LIMITED',
      });
    calls.push(now);
    recent.set(personId, calls);
    if (recent.size > 5000)
      for (const [id, times] of recent)
        if (!times.some((at) => now - at < 60_000)) recent.delete(id);
  };
  const record = async (question: AiQuestion, usage: Parameters<typeof tokensOf>[0]) => {
    const counts = tokensOf(usage);
    if (!counts.inputTokens && !counts.outputTokens) return null;
    const now = new Date();
    const call = await trusted().aiCall.create({
      data: { ...question, ...counts, day: dayOf(now, zone()), createdAt: now },
    });
    for (const listener of listeners)
      try {
        await listener(call);
      } catch (error) {
        console.error(`[ai] A listener of model calls failed: ${(error as Error).message}`);
      }
    return call;
  };

  const service: AiModels = {
    connection,
    offer,
    async model(ctx, input) {
      const ownerId = organizationOf(ctx);
      const personId = ctx.user?.id;
      if (!personId) throw new OperationError('UNAUTHORIZED', 'Sign in first.');
      const found = link();
      const app = connection();
      if (!found || !app)
        throw refuse('CONFLICT', 'AI_OFF', 'No AI model is connected in this app.');
      const offered = await offer(ownerId);
      const name = chooseModel({
        asked: input.model,
        organizationDefault: offered.default,
        appDefault: app.default,
        offered: offered.models,
      });
      const question: AiQuestion = {
        ownerId,
        personId,
        feature: (input.feature || 'app').slice(0, 60),
        place: (input.place ?? '').slice(0, 191),
        provider: found.provider,
        model: name,
      };
      return {
        model: languageModel(found, name),
        name,
        provider: found.provider,
        async admit() {
          rate(personId);
          for (const gate of [...gates]) await gate.check(question, ctx);
        },
        used: (usage) => record(question, usage),
      };
    },
    async text(ctx, input) {
      const call = await service.model(ctx, input);
      await call.admit();
      let result: Awaited<ReturnType<typeof generateText>>;
      try {
        result = await generateText({
          model: call.model,
          system: input.system,
          prompt: input.prompt,
          maxOutputTokens: input.maxOutputTokens ?? 2000,
          abortSignal: ctx.signal,
        });
      } catch (error) {
        console.error(`[ai] The model did not answer: ${(error as Error).message}`);
        throw refuse(
          'SERVICE_UNAVAILABLE',
          'AI_PROVIDER',
          'The AI model did not answer. Try again in a moment.',
        );
      }
      return { text: result.text, call: await call.used(result.usage) };
    },
    addPlaces(source) {
      if (places) throw new Error('AI: the places are named twice.');
      places = source;
      return () => {
        if (places === source) places = null;
      };
    },
    addGate(gate) {
      if (gates.some((item) => item.id === gate.id))
        throw new Error(`AI: the gate "${gate.id}" is installed twice.`);
      gates.push(gate);
      return () => {
        const at = gates.indexOf(gate);
        if (at >= 0) gates.splice(at, 1);
      };
    },
    onUsed(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async view(ctx) {
      organizationOf(ctx);
      const app = connection();
      return app
        ? { provider: app.provider, models: app.models, default: app.default }
        : { provider: null, models: [], default: '' };
    },
    async report(ctx, input) {
      const ownerId = organizationOf(ctx);
      const { days, granularity } = usagePeriod(input.range, Date.now(), zone());
      const db = trusted().aiCall;
      const where = { ownerId, day: { gte: days[0], lte: days[days.length - 1] } };
      const sums = { _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true } };
      const [total, perDay, perPerson, perModel, perPlace] = await Promise.all([
        db.aggregate({
          where,
          _count: { _all: true },
          _sum: { inputTokens: true, outputTokens: true, cachedTokens: true },
        }),
        db.groupBy({ by: ['day'], where, ...sums }),
        db.groupBy({ by: ['personId'], where, ...sums }),
        db.groupBy({ by: ['provider', 'model'], where, ...sums }),
        db.groupBy({ by: ['place'], where: { ...where, place: { not: '' } }, ...sums }),
      ]);
      const people = perPerson
        .map((row) => ({ id: row.personId!, ...sumOf(row) }))
        .sort(byTokens)
        .slice(0, listed);
      const names = await peopleNames(
        services,
        ownerId,
        people.map((person) => person.id).filter((id) => !id.startsWith('system:')),
        getService(services, database).trusted,
      ).catch(() => new Map<string, { name: string; image: string | null }>());
      const modelLabels = new Map(
        (connection()?.models ?? []).map((model) => [model.id, model.label]),
      );
      const placeNames = new Map(
        (places && perPlace.length ? await places.list(ownerId).catch(() => []) : []).map(
          (place) => [place.id, place.name],
        ),
      );
      return {
        range: input.range,
        granularity,
        totals: {
          ...sumOf(total),
          cachedTokens: total._sum.cachedTokens ?? 0,
          people: perPerson.filter((row) => !row.personId!.startsWith('system:')).length,
        },
        series: usageSeries(
          days,
          perDay.map((row) => ({ day: row.day!, ...sumOf(row) })),
          granularity,
        ),
        people: people.map((person) => ({
          ...person,
          name: names.get(person.id)?.name ?? '',
          image: names.get(person.id)?.image ?? null,
        })),
        models: perModel
          .map((row) => ({
            provider: row.provider!,
            model: row.model!,
            label: modelLabels.get(row.model!) ?? row.model!,
            ...sumOf(row),
          }))
          .sort(byTokens)
          .slice(0, 50),
        places: perPlace
          .map((row) => ({ id: row.place!, name: placeNames.get(row.place!) ?? '', ...sumOf(row) }))
          .sort(byTokens)
          .slice(0, listed),
        placeLabel: places?.label ?? '',
      };
    },
    dayOf: (at) => dayOf(at, zone()),
  };
  return service;
}

export default defineService(create as never, {
  requires: ['data.database'],
}) as ReturnType<typeof defineService<AiModels>>;
