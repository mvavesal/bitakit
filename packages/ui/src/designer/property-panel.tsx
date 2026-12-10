'use client';
import type { ReactNode } from 'react';
import { Button } from '../components/primitives/button.js';
import Xmark from 'reicon-react/icons/Xmark';
import { ScrollArea } from '../components/primitives/scroll-area.js';
// The head stays put; only the properties scroll, with the app's thin ScrollArea bar. The docked panel sets
// --panel-scroll-max (its room below the head); in the drawer nothing limits it and the drawer scrolls itself.
/** `className`: a host's own hook class for the panel (KnightCMS styles its field settings by one). */
export function DesignerPropertyPanel({
  header,
  notice,
  footer,
  className,
  children,
}: {
  header?: ReactNode;
  notice?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${className ? className + ' ' : ''}flex min-h-0 min-w-0 flex-1 flex-col`}>
      {header}
      {/* Pinned under the head (outside the scroll area), full width: e.g. why some properties are locked. */}
      {notice && (
        <div className="flex shrink-0 items-start gap-1.5 border-b-(length:--border-width) bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {notice}
        </div>
      )}
      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]]:max-h-(--panel-scroll-max) [&_[data-slot=scroll-area-viewport]>div]:block!">
        {children}
      </ScrollArea>
      {footer && (
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t-(length:--border-width) p-3">
          {footer}
        </footer>
      )}
    </div>
  );
}
export function DesignerPropertyHead({
  icon,
  title,
  subtitle,
  onClose,
  tile,
  closeLabel,
  iconColor,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  onClose?(): void;
  tile?: boolean;
  closeLabel?: string;
  iconColor?: string;
}) {
  const close = closeLabel ?? 'Close properties';
  return (
    <header className="flex h-12 shrink-0 items-center gap-2.5 border-b-(length:--border-width) bg-card pr-1.5 pl-3">
      {tile ? (
        <span
          aria-hidden="true"
          style={
            iconColor
              ? {
                  color: iconColor,
                  backgroundColor: `color-mix(in oklab, ${iconColor} 10%, var(--card))`,
                }
              : undefined
          }
          className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
        >
          {icon}
        </span>
      ) : (
        icon
      )}
      <div className="flex min-w-0 flex-1 flex-col leading-tight">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
      </div>
      {onClose && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={close}
          title={close}
          onClick={onClose}
        >
          <Xmark aria-hidden="true" />
        </Button>
      )}
    </header>
  );
}
