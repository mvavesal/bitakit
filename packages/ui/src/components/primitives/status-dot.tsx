import type { ReactNode } from 'react';

/** A status dot with words (the dot alone never carries the meaning). */
export function StatusDot({
  tone,
  children,
}: {
  tone: 'success' | 'muted' | 'destructive' | 'warning';
  children: ReactNode;
}) {
  const dot = {
    success: 'bg-success-foreground',
    muted: 'bg-muted-foreground/60',
    destructive: 'bg-destructive',
    warning: 'bg-warning-foreground',
  }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
      {children}
    </span>
  );
}
