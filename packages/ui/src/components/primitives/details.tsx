'use client';
import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from './accordion.js';

// The calm layout of a details panel: sections one under the other with a hairline between them, each heading with its quiet
// icon, the content indented under the heading's text; the facts as a simple two-column list (muted label, value).
// Any details panel can use it. Showing and editing an object's
// properties stays the Property Inspector's job – this only lays out a read-mostly panel.

/** The hairline above every section but the first – the cards' hairline tone (card-surface.ts) –, with the same breathing room
 *  on both sides (the panel body has gap-5). */
const divided =
  'border-t-(length:--border-width) border-foreground/10 pt-5 first:border-t-0 first:pt-0';

function Heading({ icon, title }: { icon?: ReactNode; title: ReactNode }) {
  return (
    <>
      {icon && (
        <span aria-hidden="true" className="flex shrink-0 text-muted-foreground [&_svg]:size-4">
          {icon}
        </span>
      )}
      <span className="min-w-0 truncate">{title}</span>
    </>
  );
}

/** One section of a details panel. Without a title it is only a divided block (the facts at the top, a preview). `aside`
 *  sits at the heading's right: a count, „View all“, a quiet note when there is nothing, the current value of a setting.
 *  `collapsible` turns the heading into the toggle (settings shown only when asked for), open at first with `defaultOpen`. */
export function DetailsSection({
  icon,
  title,
  aside,
  collapsible,
  defaultOpen,
  className,
  children,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  aside?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const indent = icon ? 'ps-6' : '';
  if (collapsible && title)
    return (
      <Accordion
        type="single"
        collapsible
        defaultValue={defaultOpen ? 'section' : undefined}
        className={cn(divided, className)}
      >
        <AccordionItem value="section">
          <AccordionTrigger className="items-center gap-2 py-0 hover:no-underline">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Heading icon={icon} title={title} />
              {aside && (
                <span className="ml-auto flex min-w-0 items-center gap-2 font-normal text-muted-foreground">
                  {aside}
                </span>
              )}
            </span>
          </AccordionTrigger>
          <AccordionContent className={cn('pt-3 pb-0', indent)}>{children}</AccordionContent>
        </AccordionItem>
      </Accordion>
    );
  return (
    <section className={cn('flex min-w-0 flex-col gap-3', divided, className)}>
      {title && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <Heading icon={icon} title={title} />
          </h3>
          {aside && (
            <div className="ml-auto flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              {aside}
            </div>
          )}
        </div>
      )}
      {children !== undefined && children !== null && children !== false && (
        <div className={cn('flex min-w-0 flex-1 flex-col', indent)}>{children}</div>
      )}
    </section>
  );
}

/** Facts as a simple two-column list: the muted label on the left, the value on the right; rows breathe instead of lines. */
export function DetailsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-[minmax(5.5rem,auto)_minmax(0,1fr)] items-center gap-x-6 gap-y-2.5 text-sm',
        className,
      )}
    >
      {children}
    </dl>
  );
}

/** One row of a DetailsList. */
export function DetailsItem({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{children}</dd>
    </>
  );
}
