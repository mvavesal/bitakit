'use client';
import { useId, useState } from 'react';
import { useTranslation } from '../../hooks/use-translation.js';
import { Button } from './button.js';

/** One bar: `label` names its slot (a day, a month); `null` is a gap without data, never a zero. */
export type BarPoint = { key: string; label: string; value: number | null };

/**
 * One series as thin bars in a figure, without a chart library: the title as its caption, the
 * largest value as a quiet scale mark, the first and last label below, a tooltip per bar, and the
 * numbers as a table on request, so nothing depends on colour or a pointer. Values are drawn as
 * given; an empty state is the caller's.
 */
export function BarChart({
  title,
  points,
  format,
  height = 'h-28',
  unit,
  locale,
}: {
  title: string;
  points: readonly BarPoint[];
  /** Writes a value (tooltip, table, scale); default: the number in `locale`. */
  format?: (value: number) => string;
  /** A height class for the bars. */
  height?: string;
  /** A quiet note beside the title, such as "per day". */
  unit?: string;
  locale?: string;
}) {
  const t = useTranslation();
  const write = format ?? ((value: number) => value.toLocaleString(locale));
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const tableId = useId();
  const max = Math.max(0, ...points.map((point) => point.value ?? 0));
  const shown = hover === null ? null : points[hover];
  return (
    <figure data-slot="bar-chart" className="flex min-w-0 flex-col gap-2">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm font-medium">
          {title}
          {unit && <span className="ml-1.5 font-normal text-muted-foreground">{unit}</span>}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-mr-2 h-7 shrink-0 px-2 text-xs text-muted-foreground"
          aria-expanded={table}
          aria-controls={tableId}
          onClick={() => setTable((value) => !value)}
        >
          {table
            ? t('foundationUI.chart.asChart', undefined, 'As chart')
            : t('foundationUI.chart.asTable', undefined, 'As table')}
        </Button>
      </figcaption>
      {table ? (
        <div
          id={tableId}
          className="max-h-64 overflow-auto rounded-card border-(length:--border-width) border-border"
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-1.5 font-normal">
                  {t('foundationUI.chart.period', undefined, 'Period')}
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">
                  {t('foundationUI.chart.value', undefined, 'Value')}
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.key} className="border-t-(length:--border-width) border-border/60">
                  <td className="px-3 py-1">{point.label}</td>
                  <td className="px-3 py-1 text-right tabular-nums">
                    {point.value === null ? '–' : write(point.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div id={tableId} className="relative">
          <span className="absolute -top-0.5 left-0 text-[11px] text-muted-foreground tabular-nums">
            {max > 0 ? write(max) : ''}
          </span>
          <div
            aria-hidden="true"
            className={`flex ${height} items-end gap-[2px] border-b-(length:--border-width) border-border pt-4`}
            onMouseLeave={() => setHover(null)}
          >
            {points.map((point, index) => (
              <div
                key={point.key}
                className="flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => setHover(index)}
              >
                <div
                  className={`w-full rounded-t-[4px] transition-colors motion-reduce:transition-none ${hover === index ? 'bg-primary' : 'bg-primary/70'}`}
                  style={{
                    height: point.value && max ? `${Math.max(2, (point.value / max) * 100)}%` : 0,
                  }}
                />
              </div>
            ))}
          </div>
          {shown && (
            <div
              role="presentation"
              className="pointer-events-none absolute -top-2 right-0 rounded-md border-(length:--border-width) border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-sm"
            >
              <span className="text-muted-foreground">{shown.label}: </span>
              <span className="font-medium tabular-nums">
                {shown.value === null
                  ? t('foundationUI.chart.noData', undefined, 'No data')
                  : write(shown.value)}
              </span>
            </div>
          )}
          <div
            aria-hidden="true"
            className="mt-1 flex justify-between text-[11px] text-muted-foreground"
          >
            <span>{points[0]?.label}</span>
            <span>{points.at(-1)?.label}</span>
          </div>
          <p className="sr-only">
            {t(
              'foundationUI.chart.summary',
              { count: points.length, max: write(max) },
              `${points.length} bars, the highest ${write(max)}.`,
            )}
          </p>
        </div>
      )}
    </figure>
  );
}
