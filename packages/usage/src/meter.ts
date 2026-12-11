// The meter: `record` is synchronous, O(1), without I/O or await, so it can sit in a request's
// path. Totals per process, hour and combination are written off the hot path (at most every few
// seconds, timer unref'd) through a sink. Isomorphic: no database, no node import.

/** How a counted thing ended: fine, refused (the caller's fault) or failed (ours). */
export type UsageOutcome = 'ok' | 'refused' | 'failed';
export type UsageEvent = {
  ownerId: string;
  /** What is counted: `api`, `<plugin>.<what>`. */
  meter: string;
  /** A part of the owner the event belongs to, such as a workspace (the same word as the inbox's places). */
  place?: string;
  /** One more key inside the owner, such as an API key's id. */
  subject?: string;
  /** How much of it: milliseconds, tokens, bytes. Whole numbers, never negative. */
  amount?: number;
  outcome?: UsageOutcome;
};
/** One row as the meter writes it: the running totals of this process for one hour and combination. */
export type UsageRow = {
  id: string;
  instanceId: string;
  bucketStart: Date;
  ownerId: string;
  meter: string;
  place: string;
  subject: string;
  count: number;
  refused: number;
  failed: number;
  amount: number;
  largest: number;
};
export type UsageSink = { write(row: UsageRow): Promise<void> };
type Cell = UsageRow & { dirty: boolean };
const hourMs = 3_600_000;
const maxInt = 2_000_000_000;

export class UsageMeter {
  readonly instanceId = crypto.randomUUID();
  private readonly cells = new Map<string, Cell>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private warned = 0;
  /** Events not counted because the meter was full (more than maxCells combinations in memory). */
  dropped = 0;
  constructor(
    private readonly sink: UsageSink,
    private readonly options: { intervalMs?: number; maxCells?: number } = {},
  ) {}

  /** Counts one event. Never throws, never awaits; an event without an owner or a name is not counted. */
  record(event: UsageEvent, now = Date.now()) {
    if (!event.ownerId || !event.meter) return;
    const bucket = Math.floor(now / hourMs) * hourMs;
    const place = event.place ?? '';
    const subject = event.subject ?? '';
    const name = `${bucket}|${event.ownerId}|${event.meter}|${place}|${subject}`;
    let cell = this.cells.get(name);
    if (!cell) {
      if (this.cells.size >= (this.options.maxCells ?? 20_000)) {
        this.dropped++;
        return;
      }
      cell = {
        id: crypto.randomUUID(),
        instanceId: this.instanceId,
        bucketStart: new Date(bucket),
        ownerId: event.ownerId,
        meter: event.meter,
        place,
        subject,
        count: 0,
        refused: 0,
        failed: 0,
        amount: 0,
        largest: 0,
        dirty: false,
      };
      this.cells.set(name, cell);
    }
    const amount = Number.isFinite(event.amount) ? Math.max(0, Math.round(event.amount ?? 0)) : 0;
    cell.count = Math.min(cell.count + 1, maxInt);
    if (event.outcome === 'failed') cell.failed = Math.min(cell.failed + 1, maxInt);
    else if (event.outcome === 'refused') cell.refused = Math.min(cell.refused + 1, maxInt);
    cell.amount = Math.min(cell.amount + amount, maxInt);
    cell.largest = Math.max(cell.largest, Math.min(amount, maxInt));
    cell.dirty = true;
    this.schedule();
  }
  private schedule() {
    if (this.timer || this.options.intervalMs === 0) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush().catch(() => undefined);
    }, this.options.intervalMs ?? 5_000);
    (this.timer as { unref?: () => void }).unref?.();
  }
  /**
   * Writes every changed cell (running totals, so a retry never counts twice) and forgets
   * finished hours. One flush at a time; tests and shutdown call it directly.
   */
  async flush(now = Date.now()): Promise<void> {
    while (this.running) await this.running;
    this.running = this.write(now).finally(() => {
      this.running = null;
    });
    return this.running;
  }
  private async write(now: number) {
    for (const cell of [...this.cells.values()].filter((item) => item.dirty)) {
      const { dirty: _, ...row } = cell;
      cell.dirty = false;
      try {
        await this.sink.write(row);
      } catch (error) {
        cell.dirty = true; // retried with the then current totals
        if (now - this.warned >= 10 * 60_000) {
          this.warned = now;
          console.warn(
            `[bitakit] Usage could not be stored: ${error instanceof Error ? error.message : 'unknown'}`,
          );
        }
        this.schedule();
        break;
      }
    }
    // Finished hours that are written are no longer needed (a late event of the previous hour still finds its cell).
    const keep = Math.floor(now / hourMs) * hourMs - hourMs;
    for (const [name, cell] of this.cells)
      if (!cell.dirty && cell.bucketStart.getTime() < keep) this.cells.delete(name);
  }
}

/** The calendar day (YYYY-MM-DD) of an instant in a time zone (`Europe/Berlin`; default UTC). */
export function dayOf(at: Date | number, zone = 'UTC'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}
/** The last `n` days in a time zone up to and including the day of `now`, oldest first. */
export function lastDays(n: number, now: number, zone = 'UTC'): string[] {
  const [y, m, d] = dayOf(now, zone).split('-').map(Number) as [number, number, number];
  return Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10),
  );
}
