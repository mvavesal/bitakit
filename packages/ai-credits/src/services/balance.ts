import { defineService } from '@bitakit/core';
import type {
  AiCreditOverview,
  CreditLimits,
  CreditLimitsOverview,
  CreditMeter,
  CreditPacks,
  LimitScope,
} from '../index.js';

/** The plugin's exposed operations as its screen calls them (`ai-credits.balance`). */
export type AiCreditsBalance = {
  overview(): Promise<AiCreditOverview>;
  limits(): Promise<CreditLimitsOverview>;
  limit(input: {
    scope: LimitScope;
    target?: string;
    credits: number | null | 'default';
  }): Promise<CreditLimits>;
  meter(input?: { place?: string }): Promise<CreditMeter>;
  packs(): Promise<CreditPacks>;
  buy(input: { pack: string }): Promise<{ url: string }>;
  confirm(input: { session: string }): Promise<{ handled: boolean }>;
};

export default defineService(({ remote }): AiCreditsBalance => {
  const api = (): AiCreditsBalance => {
    const found = (remote as unknown as Record<string, AiCreditsBalance | undefined>)['ai-credits'];
    if (!found?.overview)
      throw new Error(
        "The AI credits operations are not published: add 'ai-credits.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    overview: () => api().overview(),
    limits: () => api().limits(),
    limit: (input) => api().limit(input),
    meter: (input = {}) => api().meter(input),
    packs: () => api().packs(),
    buy: (input) => api().buy(input),
    confirm: (input) => api().confirm(input),
  };
});
