'use client';
import * as React from 'react';
import { cn } from 'cn';
import { Progress as ProgressPrimitive } from 'radix-ui';

/**
 * How much of something is used or done (Radix Progress: role "progressbar" with its value), a
 * primary bar on a primary tint. `tone` colours the bar when what it measures runs out: `warning`
 * near the end, `danger` at the end. Name every bar (`aria-label`); several bare percentages read
 * the same. Its stable parts are `[data-slot=progress]` and `[data-slot=progress-indicator]`.
 */
function Progress({
  className,
  value,
  tone = 'default',
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  tone?: 'default' | 'warning' | 'danger';
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      data-tone={tone === 'default' ? undefined : tone}
      value={value}
      className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-primary/15', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          'h-full w-full flex-1 bg-primary transition-transform duration-[var(--theme-motion-duration,150ms)] motion-reduce:transition-none',
          tone === 'warning' && 'bg-warning-foreground',
          tone === 'danger' && 'bg-destructive',
        )}
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
