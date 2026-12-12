import { findService, serviceKey, type RequestContext } from '@bitakit/core';
import type { LanguageModel } from 'ai';

// AI models for an app: the platform's connection, the models an organization offers, a gate
// before and a record after every model call. Browser-safe: types, keys and pure helpers.

export type AiProvider = 'openrouter' | 'openai';
/** A model the app offers, by the provider's id (`anthropic/claude-sonnet-5.5` on OpenRouter). */
export type AiModelChoice = { id: string; label: string; description?: string };

/** What a model call used, as the AI SDK reports it: `result.usage`, or one step's `usage`. */
export type AiUsage = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  inputTokenDetails?: { cacheReadTokens?: number | null } | null;
  outputTokenDetails?: { reasoningTokens?: number | null } | null;
};

/**
 * One model call as recorded (table `AiCall`). `personId` is who asked (`system:<name>` for work
 * without a person); `place` is where in the app it happened (a workspace, a project), or ''.
 * `cachedTokens` are part of `inputTokens`, `reasoningTokens` part of `outputTokens`.
 */
export type AiCallRecord = {
  id: string;
  ownerId: string;
  personId: string;
  feature: string;
  place: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  /** The calendar day in the app's time zone (`configOverrides.ai.zone`), YYYY-MM-DD. */
  day: string;
  createdAt: Date;
};

/** Who asks to call which model: every gate answers before each call. */
export type AiQuestion = {
  ownerId: string;
  personId: string;
  feature: string;
  place: string;
  provider: AiProvider;
  model: string;
};
/**
 * A rule before every model call, such as credits or a monthly limit. `check` refuses by throwing
 * an `OperationError`: its code, reason and message reach the caller. `ctx` is the request the
 * call belongs to (`ctx.can(…)` asks the person's permissions).
 */
export type AiGate = {
  id: string;
  check(question: AiQuestion, ctx: RequestContext): void | Promise<void>;
};

/** One model, chosen for one request: the AI SDK's model and the two steps around each call. */
export type AiCall = {
  model: LanguageModel;
  /** The model's id at the provider. */
  name: string;
  provider: AiProvider;
  /** Before each call (each step of a loop): the rate limit and every gate. Throws when refused. */
  admit(): Promise<void>;
  /** After each call: records what it used and tells the listeners; null when it used nothing. */
  used(usage: AiUsage | null | undefined): Promise<AiCallRecord | null>;
};

/** The app's connection: its provider and the models it offers; null when no key is set. */
export type AiConnection = { provider: AiProvider; models: AiModelChoice[]; default: string };
/** What one organization offers: its models and the one used when nobody chose. */
export type AiOffer = { models: AiModelChoice[]; default: string };

export const aiUsageRanges = ['today', '7d', '30d', '90d', 'month', 'last-month', '12m'] as const;
export type AiUsageRange = (typeof aiUsageRanges)[number];
/** Calls and tokens: `inputTokens` were sent to the model, `outputTokens` written by it. */
export type AiUsageSum = { calls: number; inputTokens: number; outputTokens: number };
export type AiUsageReport = {
  range: AiUsageRange;
  /** Per day, or per month for the last 12 months. */
  granularity: 'day' | 'month';
  totals: AiUsageSum & { cachedTokens: number; people: number };
  /** Every day (YYYY-MM-DD) or month (YYYY-MM) of the range, oldest first; zeros where nothing ran. */
  series: ({ start: string } & AiUsageSum)[];
  /** Most tokens first. Someone who left keeps the id and an empty name. */
  people: ({ id: string; name: string; image: string | null } & AiUsageSum)[];
  /** `label`: the name the app gave this model; the model's id when the app no longer lists it. */
  models: ({ provider: string; model: string; label: string } & AiUsageSum)[];
  /** Only when the app passes places; '' (no place) is left out. `name` comes from the app's
   *  places (`addPlaces`), else ''. */
  places: ({ id: string; name: string } & AiUsageSum)[];
  /** The places' heading from `addPlaces` ('Workspaces'), else ''. */
  placeLabel: string;
};
/** What the AI section shows next to the organization's own settings. */
export type AiModelsView = {
  provider: AiProvider | null;
  models: AiModelChoice[];
  default: string;
};

/** Where in the app calls happen, named by the app (a workspace, a project): the usage shows them. */
export type AiPlaces = {
  /** A heading: 'Workspaces'. */
  label: string;
  list(ownerId: string): Promise<{ id: string; name: string }[]>;
};

/** The `ai.models` service. Server code only. */
export type AiModels = {
  /** The app's connection; null when neither OPENROUTER_API_KEY nor OPENAI_API_KEY is set. */
  connection(): AiConnection | null;
  /** The models an organization offers (its settings; nothing chosen = all of the app's). */
  offer(ownerId: string): Promise<AiOffer>;
  /**
   * A model for this request: `model` is the person's pick (ignored when the organization does
   * not offer it), `feature` names what uses it (`assistant`, `emails.draft`), `place` where.
   */
  model(
    ctx: RequestContext,
    input: { feature: string; place?: string; model?: string | null },
  ): Promise<AiCall>;
  /** One question, one answer: `model`, `admit`, the AI SDK's `generateText`, `used`. */
  text(
    ctx: RequestContext,
    input: {
      feature: string;
      place?: string;
      model?: string | null;
      prompt: string;
      system?: string;
      maxOutputTokens?: number;
    },
  ): Promise<{ text: string; call: AiCallRecord | null }>;
  /** Adds a rule before every model call; returns its removal. */
  addGate(gate: AiGate): () => void;
  /** Names the app's places for the usage; returns its removal. One at a time. */
  addPlaces(source: AiPlaces): () => void;
  /** Reacts to every recorded call (credits charge here); returns its removal. */
  onUsed(listener: (call: AiCallRecord) => void | Promise<void>): () => void;
  view(ctx: RequestContext): Promise<AiModelsView>;
  report(ctx: RequestContext, input: { range: AiUsageRange }): Promise<AiUsageReport>;
  /** The calendar day of an instant in the app's time zone. */
  dayOf(at: number | Date): string;
};
export const aiModels = serviceKey<AiModels>('ai.models');
export const readAi = { ai: ['read'] } as const;

const dayFormats = new Map<string, Intl.DateTimeFormat>();
/** The calendar day of an instant in a time zone, YYYY-MM-DD. */
export function dayOf(at: number | Date, zone = 'UTC'): string {
  let format = dayFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dayFormats.set(zone, format);
  }
  return format.format(at instanceof Date ? at : new Date(at));
}
const dayMs = 86_400_000;
const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);
/** The last `count` days up to and including today in a time zone, oldest first. */
export function lastDays(count: number, now: number, zone = 'UTC'): string[] {
  const end = Date.parse(`${dayOf(now, zone)}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => isoDay(end - (count - 1 - index) * dayMs));
}
/** The days of a range (oldest first) and how its chart groups them. */
export function usagePeriod(
  range: AiUsageRange,
  now: number,
  zone = 'UTC',
): { days: string[]; granularity: 'day' | 'month' } {
  const today = dayOf(now, zone);
  const [year, month] = today.split('-').map(Number) as [number, number];
  const span = (from: number, to: string) => {
    const days: string[] = [];
    for (let at = from; isoDay(at) <= to; at += dayMs) days.push(isoDay(at));
    return days;
  };
  if (range === 'today') return { days: [today], granularity: 'day' };
  if (range === 'month')
    return { days: span(Date.UTC(year, month - 1, 1), today), granularity: 'day' };
  if (range === 'last-month')
    return {
      days: span(Date.UTC(year, month - 2, 1), isoDay(Date.UTC(year, month - 1, 0))),
      granularity: 'day',
    };
  if (range === '12m')
    return { days: span(Date.UTC(year, month - 12, 1), today), granularity: 'month' };
  return {
    days: lastDays(range === '7d' ? 7 : range === '30d' ? 30 : 90, now, zone),
    granularity: 'day',
  };
}
/** Every day (or month) of a range with the sums filled in; `rows` are sums per day. */
export function usageSeries(
  days: readonly string[],
  rows: readonly ({ day: string } & AiUsageSum)[],
  granularity: 'day' | 'month' = 'day',
): ({ start: string } & AiUsageSum)[] {
  const slotOf = (day: string) => (granularity === 'month' ? day.slice(0, 7) : day);
  const slots = new Map<string, AiUsageSum>();
  for (const day of days)
    if (!slots.has(slotOf(day)))
      slots.set(slotOf(day), { calls: 0, inputTokens: 0, outputTokens: 0 });
  for (const row of rows) {
    const slot = slots.get(slotOf(row.day));
    if (!slot) continue;
    slot.calls += row.calls;
    slot.inputTokens += row.inputTokens;
    slot.outputTokens += row.outputTokens;
  }
  return [...slots].map(([start, sum]) => ({ start, ...sum }));
}

/** The models an organization offers: its stored ids, kept to the app's; nothing usable = all. */
export function offeredModels(all: readonly AiModelChoice[], stored: unknown): AiModelChoice[] {
  const ids = Array.isArray(stored)
    ? stored.filter((id): id is string => typeof id === 'string')
    : [];
  const kept = all.filter((model) => ids.includes(model.id));
  return kept.length ? kept : [...all];
}
/**
 * The model a request uses: the person's pick, else the organization's default, else the app's,
 * else the first offered; never one the organization does not offer.
 */
export function chooseModel(input: {
  asked?: unknown;
  organizationDefault?: unknown;
  appDefault: string;
  offered: readonly AiModelChoice[];
}): string {
  const ok = (id: unknown): id is string =>
    typeof id === 'string' && input.offered.some((model) => model.id === id);
  if (ok(input.asked)) return input.asked;
  if (ok(input.organizationDefault)) return input.organizationDefault;
  if (ok(input.appDefault)) return input.appDefault;
  return input.offered[0]?.id ?? input.appDefault;
}
/** Token counts of a call, whole and never negative; the cached and reasoning parts never exceed their whole. */
export function tokensOf(usage: AiUsage | null | undefined) {
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? Math.min(Math.round(value), 2_000_000_000)
      : 0;
  const inputTokens = count(usage?.inputTokens);
  const outputTokens = count(usage?.outputTokens);
  return {
    inputTokens,
    outputTokens,
    cachedTokens: Math.min(count(usage?.inputTokenDetails?.cacheReadTokens), inputTokens),
    reasoningTokens: Math.min(count(usage?.outputTokenDetails?.reasoningTokens), outputTokens),
  };
}

type PeopleTables = {
  member?: { findMany(args: object): Promise<{ userId: string }[]> };
  user?: {
    findMany(args: object): Promise<{ id: string; name?: string | null; image?: string | null }[]>;
  };
};
/**
 * The app's people: the contract `organizationPeople` of `@bitakit/core`, asked by its name and with only the
 * part read here, so this package needs no newer core and an app whose sign-in does not answer
 * yet still starts.
 */
type PeopleAnswer = {
  members(
    organizationId: string,
    ids?: readonly string[],
  ): Promise<{ id: string; name?: string | null; image?: string | null }[]>;
};
const people = serviceKey<PeopleAnswer>('organizationPeople');
/**
 * Trusted server code: the names of an organization's members (all of them, or `ids`), asked of
 * the app's sign-in (`organizationPeople`, the contract of `@bitakit/core`). Never someone outside it. This
 * package knows no sign-in engine and no sign-in table.
 *
 * `tables` is for one more release: where the app's sign-in does not answer yet, the
 * names are read from the sign-in tables as before (`memberNames`).
 */
export async function peopleNames(
  services: Parameters<typeof findService>[0],
  organizationId: string,
  ids?: readonly string[],
  tables?: unknown,
): Promise<Map<string, { name: string; image: string | null }>> {
  if (ids && !ids.length) return new Map();
  const directory = findService(services, people);
  if (!directory) return memberNames(tables, organizationId, ids);
  const members = await directory.members(organizationId, ids);
  return new Map(
    members.map((person) => [person.id, { name: person.name ?? '', image: person.image ?? null }]),
  );
}
/**
 * @deprecated Reads Better Auth's tables `member` and `user` by name. Use `peopleNames`, which
 * asks the app's sign-in; this stays for one release as its fallback.
 */
export async function memberNames(
  tables: unknown,
  organizationId: string,
  ids?: readonly string[],
): Promise<Map<string, { name: string; image: string | null }>> {
  const { member, user } = (tables ?? {}) as PeopleTables;
  if (!member?.findMany || !user?.findMany || (ids && !ids.length)) return new Map();
  const members = await member.findMany({
    where: { organizationId, ...(ids ? { userId: { in: [...ids] } } : {}) },
  });
  const inside = [...new Set(members.map((row) => row.userId))];
  if (!inside.length) return new Map();
  const people = await user.findMany({ where: { id: { in: inside } } });
  return new Map(
    people.map((person) => [person.id, { name: person.name ?? '', image: person.image ?? null }]),
  );
}
