import { defineService } from '@bitakit/core';
import type { BillingState, Interval } from '../index.js';

/** The plugin's exposed operations as the screens call them (`billing.account`). */
export type BillingAccount = {
  state(): Promise<BillingState>;
  /** The provider's page to subscribe to a plan. */
  checkout(input: { plan: string; interval: Interval }): Promise<{ url: string }>;
  /** The provider's page to switch the running subscription to another plan or period. */
  change(input: { plan: string; interval: Interval }): Promise<{ url: string }>;
  /** Back from paying: the checkout `session` from the address, read back from the provider. */
  confirm(input: { session: string }): Promise<{ handled: boolean }>;
  /** The organization's own billing page at the provider. */
  portal(): Promise<{ url: string }>;
  /** The provider's page to pay once for an item; `path` is the page to come back to. */
  buy(input: { item: string; quantity?: number; path?: string }): Promise<{ url: string }>;
};

export default defineService(({ remote }): BillingAccount => {
  const api = (): BillingAccount => {
    const found = (remote as unknown as Record<string, BillingAccount | undefined>).billing;
    if (!found?.state)
      throw new Error(
        "Billing's operations are not published: add 'billing.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    state: () => api().state(),
    checkout: (input) => api().checkout(input),
    change: (input) => api().change(input),
    confirm: (input) => api().confirm(input),
    portal: () => api().portal(),
    buy: (input) => api().buy(input),
  };
});
