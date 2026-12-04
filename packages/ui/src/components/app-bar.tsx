'use client';
import { useContext, type ReactNode } from 'react';
import { BitaKitContext } from '../providers/foundation-context.js';
import { PluginSlot } from './plugin-slot.js';
import { cn } from 'cn';

export type AppBarProps = {
  left?: ReactNode;
  center?: ReactNode;
  right?: ReactNode;
  bottom?: ReactNode;
  className?: string;
};

/**
 * Composable application header; product content and navigation are supplied by the consumer.
 *
 * Below `lg` the bar is one wrapping row. `left` never gets narrower than its controls (text in
 * it wraps; a part that should shrink instead, such as scrolling links, sets `w-0 flex-1`), and
 * `right` moves to its own line when both do not fit, wrapping its own controls there, so
 * neither side covers the other. From `lg` three columns keep `center` centered; below it
 * `center` is a full-width last line.
 */
export function AppBar({ left, center, right, bottom, className }: AppBarProps) {
  const foundation = useContext(BitaKitContext);
  return (
    <header
      className={cn(
        'shrink-0 wrap-anywhere border-b-(length:--border-width) border-foreground/15 bg-card',
        className,
      )}
    >
      <div className="flex min-h-14 min-w-0 flex-wrap items-center gap-3 px-4 py-2 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="flex flex-1 items-center gap-3 lg:min-w-0">{left}</div>
        <div className="order-last min-w-0 basis-full empty:hidden lg:order-none">{center}</div>
        <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-3 lg:col-start-3">
          {foundation && <PluginSlot name="app-bar.end" />}
          {right}
        </div>
      </div>
      {bottom != null && (
        <div className="min-w-0 border-t-(length:--border-width) empty:hidden">{bottom}</div>
      )}
    </header>
  );
}
