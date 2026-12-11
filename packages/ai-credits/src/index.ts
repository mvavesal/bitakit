import { serviceKey, type RequestContext } from '@bitakit/core';
import type { AiCallRecord, AiQuestion } from '@bitakit/ai';

// AI credits: one balance per organization that model calls use up, monthly limits for people and
// places, packs sold through billing, and a note to owners and admins when credits run low. Every
// decision (the price of a call, whether a call may run, when credits count as low) is a chain other
// plugins can wrap or replace. Browser-safe: types, keys and pure helpers.

/** Amounts are stored in thousandths of a credit, so fractions of a credit stay exact integers. */
export const creditUnit = 1000;
export const creditKinds = ['grant', 'purchase', 'usage', 'adjustment'] as const;
export type CreditKind = (typeof creditKinds)[number];
export const creditLimits = {
  note: 180,
  entries: 50,
  perEntry: 2_000_000,
  listed: 500,
  monthly: 2_000_000_000,
} as const;
/** A default per person, single people, and places (the app's workspaces or projects). */
export const limitScopes = ['person-default', 'person', 'place'] as const;
export type LimitScope = (typeof limitScopes)[number];
export const creditLevels = ['ok', 'low', 'empty'] as const;
export type CreditLevel = (typeof creditLevels)[number];

/**
 * Whole credits per calendar month. `person`: the default for everyone (null = none); `people`:
 * single people (a number, or null = no limit for this person); `places`: per place.
 */
export type CreditLimits = {
  person: number | null;
  people: Record<string, number | null>;
  places: Record<string, number>;
};
/** Credits used this month and the limit they count against (null = no limit). */
export type CreditAllowance = { used: number; limit: number | null };
/**
 * What a person sees of the credits: their own and their place's use this month against the
 * limits, and – never as numbers – how much of the organization's credits is left (`left`: 0 to 1
 * of what was there after credits were last added). `renews`: the first day of the next month.
 */
export type CreditMeter = {
  month: string;
  renews: string;
  person: CreditAllowance;
  place: CreditAllowance;
  organization: { left: number; level: CreditLevel };
};
/** One person or place with this month's use. `own`: a person's own limit, not the default. */
export type CreditLimitRow = {
  id: string;
  name: string;
  image: string | null;
  used: number;
  limit: number | null;
  own: boolean;
};
export type CreditLimitsOverview = {
  month: string;
  renews: string;
  person: number | null;
  people: CreditLimitRow[];
  /** Only when the app names its places (`addPlaces`). */
  places: CreditLimitRow[];
  /** How the app calls a place, as a heading and in a sentence: 'Workspaces', 'workspace'. */
  placeLabel: string;
  placeNoun: string;
};

/** The balance in credits and the balance right after credits were last added. */
export type CreditState = { organizationId: string; balance: number; reference: number };
/** What the allow chain decides about: the call asked for, the request, the balance right now. */
export type CreditQuestion = AiQuestion & { balance: number; ctx: RequestContext };
export type CreditDecision = { ok: true } | { ok: false; code: string; message: string };
/** What a call is priced by. */
export type PricedCall = Pick<
  AiCallRecord,
  | 'provider'
  | 'model'
  | 'feature'
  | 'inputTokens'
  | 'outputTokens'
  | 'cachedTokens'
  | 'reasoningTokens'
>;
export type PriceHandler = (
  call: PricedCall,
  next: () => Promise<number>,
) => number | Promise<number>;
export type AllowHandler = (
  question: CreditQuestion,
  next: () => Promise<CreditDecision>,
) => CreditDecision | Promise<CreditDecision>;
export type LevelHandler = (
  state: CreditState,
  next: () => Promise<CreditLevel>,
) => CreditLevel | Promise<CreditLevel>;
/** Names the app's places so limits can be set for them (KnightCMS: its workspaces). */
export type CreditPlaces = {
  /** A heading: 'Workspaces'. */
  label: string;
  /** In a sentence: 'workspace'. */
  noun: string;
  list(organizationId: string): Promise<{ id: string; name: string }[]>;
};

export type AiCreditEntry = {
  id: string;
  kind: Exclude<CreditKind, 'usage'>;
  credits: number;
  note: string;
  /** Who added or corrected them; null for the app itself. */
  actor: { id: string; name: string; image: string | null } | null;
  createdAt: string;
};
export type AiCreditOverview = {
  /** Credits left; may be slightly below zero after the last call before the stop. */
  balance: number;
  level: CreditLevel;
  reference: number;
  usedToday: number;
  usedThisMonth: number;
  month: string;
  /** Credits used per day over the last 30 days, oldest first. */
  usage: { day: string; credits: number }[];
  /** Credits added or corrected, newest first; usage is summed, never listed call by call. */
  entries: AiCreditEntry[];
  /** Whether the person asking may buy credits and set limits. */
  canManage: boolean;
};
/** A pack on sale: `amount` in the currency's smallest unit (cents). */
export type CreditPack = { id: string; credits: number; amount: number; currency: string };
/** `available`: billing is installed and payments are set up. */
export type CreditPacks = { available: boolean; packs: CreditPack[] };
export type CreditLevelEvent = {
  organizationId: string;
  level: CreditLevel;
  balance: number;
  reference: number;
};

/** Credits per 1,000 tokens: sent (`in`), read from the provider's cache (`cached`), written (`out`). */
export type TokenPrice = { in: number; out: number; cached: number };
/** A model without its own price (`configOverrides['ai-credits'].prices`). PLACEHOLDER proportions. */
export const defaultPrice: TokenPrice = { in: 1, out: 5, cached: 0.1 };
/** PLACEHOLDER packs: set the real ones in `configOverrides['ai-credits'].packs` before selling. */
export const defaultPacks: readonly CreditPack[] = [
  { id: 'small', credits: 2_000, amount: 1_000, currency: 'eur' },
  { id: 'medium', credits: 10_000, amount: 4_500, currency: 'eur' },
  { id: 'large', credits: 50_000, amount: 20_000, currency: 'eur' },
];
/** Pure: the credits of one call – fresh input, cached input and output, each at its rate. */
export function priceOf(
  call: Pick<PricedCall, 'model' | 'inputTokens' | 'outputTokens' | 'cachedTokens'>,
  table: Readonly<Record<string, TokenPrice>> = {},
  fallback: TokenPrice = defaultPrice,
): number {
  const price = table[call.model] ?? fallback;
  const input = Math.max(call.inputTokens, 0);
  const cached = Math.min(Math.max(call.cachedTokens, 0), input);
  return (
    ((input - cached) * price.in +
      cached * price.cached +
      Math.max(call.outputTokens, 0) * price.out) /
    1000
  );
}
/** Low = this share (or less) of what was there right after credits were last added. */
export const lowShare = 0.2;
/** Pure: used up at or below zero; low at or below the share of the reference; else ok. */
export function levelOf(
  state: { balance: number; reference: number },
  share = lowShare,
): CreditLevel {
  if (state.balance <= 0) return 'empty';
  return state.reference > 0 && state.balance <= state.reference * share ? 'low' : 'ok';
}
/** Pure: whether a limit is reached (no limit = never). */
export const limitReached = (allowance: CreditAllowance) =>
  allowance.limit !== null && allowance.used >= allowance.limit;

/** The reasons a call is refused: a reached limit is not „buy more“, so each has its own. */
export const creditRefusals = {
  empty: 'AI_CREDITS_EMPTY',
  person: 'AI_CREDITS_PERSON_LIMIT',
  place: 'AI_CREDITS_PLACE_LIMIT',
} as const;
export const emptyMessage = (mayAdd: boolean) =>
  mayAdd
    ? "The organization's AI credits are used up. Add credits to continue."
    : "The organization's AI credits are used up. Ask an owner or administrator to add credits.";
/** Pure: a renewal day (YYYY-MM-DD) as messages write it: "January 1, 2027". */
export const renewalDay = (day: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
export const personLimitMessage = (renews: string) =>
  `You have used your AI credits for this month. They renew on ${renews}.`;
export const placeLimitMessage = (renews: string, noun = 'place') =>
  `This ${noun} has used its AI credits for this month. They renew on ${renews}.`;

/** Pure: the `count` days up to and including `today` (YYYY-MM-DD), oldest first. */
export function daysUntil(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(end - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}
/** Pure: the calendar month of a day, its first and last day, and the day the next one starts. */
export function monthOf(today: string) {
  const month = today.slice(0, 7);
  const [year, index] = month.split('-').map(Number) as [number, number];
  return {
    month,
    from: `${month}-01`,
    to: `${month}-31`,
    renews: new Date(Date.UTC(year, index, 1)).toISOString().slice(0, 10),
  };
}
/** Pure: whole credits for the figures – what is left rounds down, what was used rounds up; never below 0. */
export const wholeCredits = (credits: number, used = false) =>
  Math.max(0, used ? Math.ceil(credits - 1e-9) : Math.floor(credits + 1e-9));
/**
 * Pure: how many days the credits last at the pace of the last seven days (days without use
 * included); null when nothing was used or nothing is left.
 */
export function daysLeft(balance: number, usage: readonly { credits: number }[]): number | null {
  const week = usage.slice(-7);
  const pace = week.reduce((sum, point) => sum + point.credits, 0) / Math.max(1, week.length);
  return balance > 0 && pace > 0 ? Math.floor(balance / pace) : null;
}
/** Pure: a pack's price in its currency, written the way the language writes money. */
export const packPrice = (pack: Pick<CreditPack, 'amount' | 'currency'>, locale?: string) =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: pack.currency.toUpperCase(),
  }).format(pack.amount / 100);

/** The `ai-credits.credits` service. Server code only. */
export type AiCredits = {
  /** Adds a price step; returns its removal. The last one added runs first and gets `next`. */
  onPrice(id: string, handler: PriceHandler): () => void;
  /** Adds an allow step; returns its removal. The last one added runs first and gets `next`. */
  onAllow(id: string, handler: AllowHandler): () => void;
  /** Adds a level step; returns its removal. The last one added runs first and gets `next`. */
  onLevel(id: string, handler: LevelHandler): () => void;
  /** Names the app's places, so limits can be set for them; returns its removal. One at a time. */
  addPlaces(source: CreditPlaces): () => void;
  price(call: PricedCall): Promise<number>;
  level(state: CreditState): Promise<CreditLevel>;
  balance(organizationId: string): Promise<number>;
  state(organizationId: string): Promise<CreditState>;
  /**
   * Trusted: adds (`grant`, `purchase`) or corrects (`adjustment`, may be negative) credits. `key`
   * makes it happen once: a second call with it adds nothing and answers false.
   */
  add(input: {
    organizationId: string;
    credits: number;
    kind: Exclude<CreditKind, 'usage'>;
    note?: string;
    actorId?: string;
    key?: string;
  }): Promise<boolean>;
  /** Trusted: charges one recorded call once (its id); false when nothing was charged. */
  charge(call: AiCallRecord): Promise<boolean>;
  /** The gate before a call: refuses with the decision's reason (403). */
  admit(question: AiQuestion, ctx: RequestContext): Promise<void>;
  limits(organizationId: string): Promise<CreditLimits>;
  allowance(who: {
    organizationId: string;
    personId: string;
    place: string;
  }): Promise<{ month: string; renews: string; person: CreditAllowance; place: CreditAllowance }>;
  meter(ctx: RequestContext, input?: { place?: string }): Promise<CreditMeter>;
  overview(ctx: RequestContext): Promise<AiCreditOverview>;
  limitsOverview(ctx: RequestContext): Promise<CreditLimitsOverview>;
  setLimit(
    ctx: RequestContext,
    input: { scope: LimitScope; target?: string; credits: number | null | 'default' },
  ): Promise<CreditLimits>;
  packs(): CreditPacks;
  buy(ctx: RequestContext, input: { pack: string }): Promise<{ url: string }>;
  confirm(ctx: RequestContext, input: { session: string }): Promise<{ handled: boolean }>;
  /** Resolves once every charge that was started is finished (tests; a shutdown may wait). */
  idle(): Promise<void>;
};
export const aiCredits = serviceKey<AiCredits>('ai-credits.credits');
/** Who sees the balance and the limits, and who adds credits and sets limits. */
export const readAiCredits = { aiCredits: ['read'] } as const;
export const manageAiCredits = { aiCredits: ['manage'] } as const;
