'use client';
import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.js';
import { cn } from 'cn';
import { indicatorClass, indicatorMotion, useIndicator } from './tabs.js';

/** One segment. `hint` explains a disabled one (tooltip and description). */
export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  hint?: string;
};

const heights = { xs: 'h-6 text-xs', sm: 'h-7 text-xs', default: 'h-8 text-sm' } as const;

/**
 * The one segmented control: a few pressed buttons in a muted track with the
 * tabs' sliding pill (tabs.tsx: same look, same motion, still for reduced motion). A `group` of toggle
 * buttons (`aria-pressed`), Tab moves between them, Enter or Space chooses. For a choice that applies at once or opens a
 * field (Ablauf, Zugang, Inhalt, Breite, Ausrichtung); a choice with a sentence each belongs into ChoiceList; switching
 * between panels is Tabs. Theme tokens only.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  labelledBy,
  describedBy,
  size = 'sm',
  compact,
  iconOnly,
  tooltips,
  tabIndex,
  disabled,
  className = '',
  ref,
}: {
  value: T;
  options: readonly SegmentOption<T>[];
  onChange(value: T): void;
  /** Names the group for assistive technology (or labelledBy). */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  size?: 'xs' | 'sm' | 'default';
  disabled?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  /** Icons only while the nearest `@container` is narrower than 32rem (labels stay for screen readers and as tooltip). */
  compact?: boolean;
  /** Icons only, always (the label is the button's name and tooltip). */
  iconOnly?: boolean;
  tooltips?: boolean;
  /** For toolbars that keep only the selected item's tools in the tab order. */
  tabIndex?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => track.current as HTMLDivElement);
  const { indicator, animated } = useIndicator(
    track,
    '[data-slot="segmented-item"][aria-pressed="true"]',
    '[data-slot="segmented-item"]',
  );
  return (
    <div
      ref={track}
      role="group"
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-slot="segmented"
      className={cn(
        'relative isolate inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-(--radius-control) bg-muted p-[3px]',
        className,
      )}
    >
      {indicator && (
        <span
          aria-hidden
          data-slot="segmented-indicator"
          className={cn(indicatorClass, animated && indicatorMotion)}
          style={{
            transform: `translate(${indicator.x}px, ${indicator.y}px)`,
            width: indicator.width,
            height: indicator.height,
          }}
        />
      )}
      {options.map((option) => {
        const on = option.value === value;
        const off = disabled || option.disabled;
        const button = (
          <button
            key={option.value}
            type="button"
            data-slot="segmented-item"
            data-value={option.value}
            aria-pressed={on}
            disabled={off}
            tabIndex={tabIndex}
            aria-label={iconOnly ? option.label : undefined}
            title={option.hint ?? ((compact || iconOnly) && option.icon ? option.label : undefined)}
            aria-description={option.hint}
            onClick={() => {
              if (!on) onChange(option.value);
            }}
            className={cn(
              'inline-flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-[max(0px,calc(var(--radius-control)-3px))] font-medium whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none [&_svg]:size-4 [&_svg]:shrink-0',
              heights[size],
              iconOnly && option.icon
                ? size === 'xs'
                  ? 'w-7'
                  : 'w-8'
                : size === 'default'
                  ? 'px-3'
                  : size === 'xs'
                    ? 'px-2'
                    : 'px-2.5',
              on ? 'text-foreground' : 'text-muted-foreground enabled:hover:text-foreground',
            )}
          >
            {option.icon}
            {!(iconOnly && option.icon) && (
              <span
                className={
                  compact && option.icon ? 'sr-only @lg:not-sr-only @lg:truncate' : 'truncate'
                }
              >
                {option.label}
              </span>
            )}
          </button>
        );
        return tooltips ? (
          <Tooltip key={option.value}>
            <TooltipTrigger asChild>{button}</TooltipTrigger>
            <TooltipContent>{option.hint ?? option.label}</TooltipContent>
          </Tooltip>
        ) : (
          button
        );
      })}
    </div>
  );
}
