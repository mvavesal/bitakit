import { serviceKey } from '@bitakit/core';
import type { Usage } from './server/services/meter.js';

// Usage: how often something happened for an organization and how much of it, counted per hour.
// A plugin counts with one line; a plan's ceiling asks for the total; a chart asks for the days.

export * from './meter.js';
export type { Usage } from './server/services/meter.js';
/** The meter: `getService(services, usage).record({ ownerId, meter: 'notes.shared' })`. */
export const usage = serviceKey<Usage>('usage.meter');
/** The permission that reads an organization's usage. */
export const readUsage = { usage: ['read'] } as const;

/** One day of a meter as a chart shows it. */
export type UsageDay = {
  day: string;
  count: number;
  refused: number;
  failed: number;
  amount: number;
};
export type UsageTotal = Omit<UsageDay, 'day'>;
export const usageLimits = { days: 90, keepDays: 400 } as const;
