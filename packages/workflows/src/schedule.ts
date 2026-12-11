import { Cron, CronDate } from 'croner';
import { z } from 'zod';

// When a schedule starts its workflow: a cron (in a time zone, optionally between a start and an
// end), once at a moment, or every N minutes, hours, days, weeks, months or years from a start.
// Moved from KnightCMS's visual workflows (2026-12-11), which store schedules this way.

/** A moment as a person writes it, in the schedule's time zone: 2026-12-24T09:00. */
const localMoment = z
  .string()
  .max(16)
  .optional()
  .refine((value) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 16) === value;
  }, 'Write a date and time like 2026-12-24T09:00.');

export const scheduleSettings = z
  .object({
    kind: z
      .enum(['cron', 'once', 'interval'])
      .optional()
      .meta({
        title: 'Repeats',
        choices: { cron: 'At the times of a schedule', once: 'Once', interval: 'Every …' },
      }),
    cron: z.string().trim().max(120).optional().meta({
      title: 'When',
      placeholder: '0 9 * * 1-5',
      description:
        'Minute, hour, day of the month, month and weekday: 0 9 * * 1-5 runs at 9:00 on weekdays, */15 * * * * every 15 minutes.',
    }),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .default('UTC')
      .meta({ title: 'Time zone', placeholder: 'Europe/Berlin' }),
    start: localMoment.meta({ title: 'From', placeholder: '2026-12-24T09:00' }),
    end: localMoment.meta({ title: 'Until', placeholder: '2027-12-24T09:00' }),
    every: z.number().int().min(1).max(1000).optional().meta({ title: 'Every' }),
    unit: z
      .enum(['minutes', 'hours', 'days', 'weeks', 'months', 'years'])
      .optional()
      .meta({ title: 'Unit' }),
  })
  .superRefine((value, context) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value.timezone });
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['timezone'],
        message: 'Choose a known time zone, like Europe/Berlin.',
      });
      return;
    }
    if (value.start && value.end && value.end <= value.start)
      context.addIssue({
        code: 'custom',
        path: ['end'],
        message: 'Choose an end after the start.',
      });
    if (value.kind === 'once' || value.kind === 'interval') {
      if (!value.start)
        context.addIssue({ code: 'custom', path: ['start'], message: 'Choose when it starts.' });
      if (value.kind === 'interval' && (!value.unit || !value.every))
        context.addIssue({ code: 'custom', path: ['every'], message: 'Choose how often.' });
      return;
    }
    if (!value.cron) {
      context.addIssue({ code: 'custom', path: ['cron'], message: 'Choose when it runs.' });
      return;
    }
    try {
      new Cron(value.cron, {
        paused: true,
        timezone: value.timezone,
        mode: '5-part',
        startAt: value.start || undefined,
        stopAt: value.end || undefined,
      }).stop();
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['cron'],
        message: 'This is no schedule; 0 9 * * 1-5 is one.',
      });
    }
  });
export type ScheduleSettings = z.infer<typeof scheduleSettings>;

/** The next three slots after `after`; fewer or none when the schedule ends. */
export function scheduleSlots(settings: ScheduleSettings, after: Date): Date[] {
  if (settings.kind === 'once' || settings.kind === 'interval') return everySlots(settings, after);
  const timer = new Cron(settings.cron ?? '', {
    paused: true,
    timezone: settings.timezone,
    mode: '5-part',
    startAt: settings.start || undefined,
    stopAt: settings.end || undefined,
  });
  try {
    return timer.nextRuns(3, after);
  } finally {
    timer.stop();
  }
}
/** The next slot after `after`; none when the schedule has no more. */
export const nextSlot = (settings: ScheduleSettings, after: Date): Date | null =>
  scheduleSlots(settings, after)[0] ?? null;

/** Minutes and hours are time that passes; days and longer keep the start's time on the clock. */
function everySlots(value: ScheduleSettings, from: Date): Date[] {
  const start = new CronDate(`${value.start ?? ''}:00`, value.timezone).getDate();
  const end = value.end ? new CronDate(`${value.end}:00`, value.timezone).getDate() : null;
  const accept = (date: Date) => date > from && (!end || date < end);
  if (value.kind === 'once') return accept(start) ? [start] : [];
  const every = value.every!;
  const unit = value.unit!;
  const result: Date[] = [];
  if (unit === 'minutes' || unit === 'hours') {
    const span = every * (unit === 'minutes' ? 60_000 : 3_600_000);
    for (
      let n = Math.max(0, Math.floor((from.getTime() - start.getTime()) / span) + 1);
      result.length < 3;
      n++
    ) {
      const date = new Date(start.getTime() + span * n);
      if (!Number.isFinite(date.getTime()) || (end && date >= end)) break;
      if (accept(date)) result.push(date);
    }
    return result;
  }
  const anchor = new Date(`${value.start}:00Z`);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: value.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(from);
  const part = (key: string) => Number(parts.find((item) => item.type === key)?.value);
  const localFrom = Date.UTC(part('year'), part('month') - 1, part('day'));
  const monthly = unit === 'months' || unit === 'years';
  const span = every * (unit === 'weeks' ? 7 : unit === 'years' ? 12 : 1);
  const elapsed = monthly
    ? (part('year') - anchor.getUTCFullYear()) * 12 + part('month') - 1 - anchor.getUTCMonth()
    : (localFrom - anchor.getTime()) / 86_400_000;
  const first = Math.max(0, Math.floor(elapsed / span) - 1);
  for (let n = first; n < first + 500 && result.length < 3; n++) {
    const local = new Date(anchor);
    if (monthly) {
      local.setUTCDate(1);
      local.setUTCMonth(anchor.getUTCMonth() + n * span);
      local.setUTCDate(anchor.getUTCDate());
      // The 31st in a shorter month does not exist: that month has no slot.
      if (
        local.getUTCDate() !== anchor.getUTCDate() ||
        local.getUTCMonth() !== (anchor.getUTCMonth() + n * span) % 12
      )
        continue;
    } else local.setUTCDate(anchor.getUTCDate() + n * span);
    if (local.getUTCFullYear() > 9999) break;
    const date = new CronDate(local.toISOString().slice(0, 19), value.timezone).getDate();
    if (end && date >= end) break;
    // A time the clock skips when it springs forward has no slot; the schedule does not shift.
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: value.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
    if (clock !== value.start!.slice(11, 16)) continue;
    if (accept(date)) result.push(date);
  }
  return result;
}
