'use client';

import * as React from 'react';
import { cn } from 'cn';
import { cardSurface } from './card-surface.js';

/** Whether the table has its own frame (`<Table framed>`). */
const Framed = React.createContext(false);

/**
 * A table. Plain by default: the outer columns line up with the text around it, as in a card, a
 * panel or a reply. `framed` for a list that stands on a page: the card frame, a muted header band,
 * comfortable rows and padding inside the frame; it scrolls sideways when the screen is narrow.
 */
function Table({
  className,
  framed = false,
  ...props
}: React.ComponentProps<'table'> & { framed?: boolean }) {
  return (
    <Framed.Provider value={framed}>
      <div
        data-slot="table-container"
        data-framed={framed ? '' : undefined}
        className={cn('relative w-full', framed && cn(cardSurface, 'overflow-x-auto'))}
      >
        <table
          data-slot="table"
          className={cn('w-full caption-bottom text-sm', className)}
          {...props}
        />
      </div>
    </Framed.Provider>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        '[&_tr]:border-b-(length:--border-width) [&_tr]:hover:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  const framed = React.useContext(Framed);
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        '[&_tr]:border-b-(length:--border-width)',
        // The frame closes the list; the last row needs no line of its own.
        framed && '[&_tr:last-child]:border-b-0',
        className,
      )}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        'border-t-(length:--border-width) border-border/70 bg-transparent text-muted-foreground [&>tr]:last:border-b-0',
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'border-b-(length:--border-width) border-border/70 transition-colors hover:bg-muted/25 has-aria-expanded:bg-muted/25 data-[state=selected]:bg-muted/50',
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  const framed = React.useContext(Framed);
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-11 px-3 text-left align-middle font-normal whitespace-nowrap text-muted-foreground [&:has([role=checkbox])]:pr-0',
        framed ? 'bg-[color-mix(in_oklab,var(--muted)_55%,var(--card))]' : 'first:pl-0 last:pr-0',
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  const framed = React.useContext(Framed);
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'px-3 py-3 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        framed ? 'h-14' : 'first:pl-0 last:pr-0',
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-4 text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
