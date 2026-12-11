'use client';
import type { ReactNode } from 'react';
import { Badge } from './badge.js';
import { cn } from 'cn';

// One status chip for every list: a soft wash
// of the tone, a thin border in it and the text in the full tone – the central --alert-* colours, so a „Failed“ run, an
// „Unpublished changes“ entry and an alert speak the same colour. Neutral is the quiet muted chip with a border.
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
const tones: Record<StatusTone, string> = {
  neutral: 'border-border bg-muted/60 text-muted-foreground',
  info: 'border-alert-info-border bg-alert-info-surface text-alert-info',
  success: 'border-alert-success-border bg-alert-success-surface text-alert-success',
  warning:
    'border-alert-warning-border bg-alert-warning-surface text-[color-mix(in_oklch,var(--alert-warning)_75%,var(--foreground))]',
  error: 'border-alert-error-border bg-alert-error-surface text-alert-error',
};

/** `pulse` adds a small beating dot for something still going (a running run). */
export function StatusChip({
  tone,
  pulse,
  className,
  children,
}: {
  tone: StatusTone;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Badge variant="outline" data-tone={tone} className={cn(tones[tone], className)}>
      {pulse && (
        <span
          aria-hidden="true"
          className="size-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none"
        />
      )}
      {children}
    </Badge>
  );
}
