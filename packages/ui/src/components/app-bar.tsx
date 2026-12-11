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
 * The bar follows its own width, not the window's: the sidebar and a docked side panel (the
 * assistant) make it narrower than the screen. Below 64rem it is one wrapping row. `left` never
 * gets narrower than its controls (text in it wraps; a part that should shrink instead, such as
 * scrolling links, sets `w-0 flex-1`), and `right` moves to its own line when both do not fit,
 * wrapping its own controls there, so neither side covers the other. From 64rem three columns
 * keep `center` centered; below it `center` is a full-width last line. Controls in the bar
 * follow its width the same way (`@max-md/app-bar:…`), so they get compact before anything wraps.
 */
export function AppBar({ left, center, right, bottom, className }: AppBarProps) {
  const foundation = useContext(BitaKitContext);
  return (
    <header
      className={cn(
        '@container/app-bar shrink-0 wrap-anywhere border-b-(length:--border-width) border-foreground/15 bg-card',
        className,
      )}
    >
      <div className="flex min-h-14 min-w-0 flex-wrap items-center gap-3 px-4 py-2 @5xl/app-bar:grid @5xl/app-bar:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="flex flex-1 items-center gap-3 @5xl/app-bar:min-w-0">{left}</div>
        <div className="order-last min-w-0 basis-full empty:hidden @5xl/app-bar:order-none">
          {center}
        </div>
        <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-3 @5xl/app-bar:col-start-3">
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
