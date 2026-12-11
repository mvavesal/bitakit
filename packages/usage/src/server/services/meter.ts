import { getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import type { UsageDay, UsageTotal } from '../../index.js';
import { dayOf, lastDays, UsageMeter, type UsageEvent, type UsageRow } from '../../meter.js';

// The app's usage. Writing is the meter's own (trusted, each process its rows); a request reads
// only its organization's hours: the database keeps organizations apart (`@@owner`).

type Sums = {
  count: number | null;
  refused: number | null;
  failed: number | null;
  amount: number | null;
};
type Where = {
  ownerId?: string;
  meter?: string;
  place?: string;
  subject?: string;
  bucketStart?: { gte?: Date; lt?: Date };
};
type Hours = {
  upsert(args: {
    where: { id: string };
    create: UsageRow;
    update: Partial<UsageRow>;
  }): Promise<unknown>;
  aggregate(args: { where: Where; _sum: Record<keyof Sums, true> }): Promise<{ _sum: Sums }>;
  groupBy(args: {
    by: ('bucketStart' | 'meter')[];
    where: Where;
    _sum: Record<keyof Sums, true>;
  }): Promise<{ bucketStart: Date; meter: string; _sum: Sums }[]>;
  deleteMany(args: { where: Where }): Promise<{ count: number }>;
};
const sums = { count: true, refused: true, failed: true, amount: true } as const;
const total = (found: Sums): UsageTotal => ({
  count: found.count ?? 0,
  refused: found.refused ?? 0,
  failed: found.failed ?? 0,
  amount: found.amount ?? 0,
});
const dayMs = 86_400_000;

function create({ services, config, onStop }: ServerServiceContext) {
  const option = <T>(key: string, fallback: T) => config.plugin.get<T>([key], fallback);
  const data = () => getService(services, database);
  const trusted = () => (data().trusted as unknown as { usageHour: Hours }).usageHour;
  const meter = new UsageMeter(
    {
      write: (row) => {
        const { count, refused, failed, amount, largest } = row;
        return trusted()
          .upsert({
            where: { id: row.id },
            create: row,
            update: { count, refused, failed, amount, largest },
          })
          .then(() => undefined);
      },
    },
    { intervalMs: option('intervalMs', 5_000), maxCells: option('maxCells', 20_000) },
  );
  onStop(() => meter.flush().catch(() => undefined));

  return {
    /** Which operations the package counts by itself: an API key's (`keys`, the default), everyone's (`all`) or none. */
    counts: option<'keys' | 'all' | 'none'>('count', 'keys'),
    /** Counts one event: synchronous, without I/O. Stored within a few seconds. */
    record: (event: UsageEvent, now?: number) => meter.record(event, now),
    /** Writes what this process counted so far. */
    flush: (now?: number) => meter.flush(now),
    /** Events not counted because too many combinations were in memory. */
    dropped: () => meter.dropped,
    /**
     * Trusted: what a meter counted for an owner since an instant (for a plan's ceiling: "calls
     * this month"). Up to a few seconds behind what other server processes counted.
     */
    async total(ownerId: string, name: string, since: Date, until?: Date): Promise<UsageTotal> {
      await meter.flush();
      const found = await trusted().aggregate({
        where: {
          ownerId,
          meter: name,
          bucketStart: { gte: since, ...(until ? { lt: until } : {}) },
        },
        _sum: sums,
      });
      return total(found._sum);
    },
    /** The request's organization, day by day (oldest first) per meter, in a time zone. */
    async days(
      ctx: RequestContext,
      input: { meter?: string; days?: number; zone?: string } = {},
      now = Date.now(),
    ): Promise<{ meters: { meter: string; days: UsageDay[]; total: UsageTotal }[] }> {
      const zone = input.zone ?? 'UTC';
      let wanted: string[];
      try {
        wanted = lastDays(input.days ?? 30, now, zone);
      } catch {
        throw new OperationError('BAD_REQUEST', 'This time zone is not known.', {
          reason: 'USAGE_ZONE',
        });
      }
      await meter.flush();
      const hours = (data().as(ctx) as unknown as { usageHour: Hours }).usageHour;
      // A day of the zone starts at most 14 hours before the same UTC day.
      const since = new Date(Date.parse(`${wanted[0]}T00:00:00Z`) - dayMs);
      const rows = await hours.groupBy({
        by: ['bucketStart', 'meter'],
        where: { bucketStart: { gte: since }, ...(input.meter ? { meter: input.meter } : {}) },
        _sum: sums,
      });
      const byMeter = new Map<string, Map<string, UsageTotal>>();
      for (const row of rows) {
        const day = dayOf(row.bucketStart, zone);
        if (!wanted.includes(day)) continue;
        const days = byMeter.get(row.meter) ?? new Map<string, UsageTotal>();
        byMeter.set(row.meter, days);
        const sum = days.get(day) ?? { count: 0, refused: 0, failed: 0, amount: 0 };
        const add = total(row._sum);
        days.set(day, {
          count: sum.count + add.count,
          refused: sum.refused + add.refused,
          failed: sum.failed + add.failed,
          amount: sum.amount + add.amount,
        });
      }
      const empty = { count: 0, refused: 0, failed: 0, amount: 0 };
      return {
        meters: [...byMeter.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, days]) => {
            const list = wanted.map((day) => ({ day, ...(days.get(day) ?? empty) }));
            return {
              meter: name,
              days: list,
              total: list.reduce<UsageTotal>(
                (sum, day) => ({
                  count: sum.count + day.count,
                  refused: sum.refused + day.refused,
                  failed: sum.failed + day.failed,
                  amount: sum.amount + day.amount,
                }),
                empty,
              ),
            };
          }),
      };
    },
    /** Trusted: removes hours older than `days` days (default 400) for every owner. */
    async cleanup(days = 400, now = Date.now()): Promise<number> {
      const removed = await trusted().deleteMany({
        where: { bucketStart: { lt: new Date(now - days * dayMs) } },
      });
      return removed.count;
    },
  };
}
export type Usage = ReturnType<typeof create>;
export default defineService(create as never, { requires: ['data.database'] }) as ReturnType<
  typeof defineService<Usage>
>;
