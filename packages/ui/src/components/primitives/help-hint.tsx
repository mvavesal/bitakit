'use client';
import type { ReactNode } from 'react';
import InfoCircle from 'reicon-react/icons/InfoCircle';
import { cn } from 'cn';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.js';
import { AlertMessage, type AlertTone } from './alert-message.js';
import { useTranslation } from '../../hooks/use-translation.js';

// The text diet's two helpers: a page or panel says one short sentence; anything more sits behind HelpHint (an „i“ with the
// rest as tooltip, reachable by keyboard), for a heading or a label, never inside a message box. Notice is the quiet info box
// (read-only hints, missing migrations), the neutral tone of AlertMessage.

export function HelpHint({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  const say = useTranslation();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label ?? say('foundationUI.help.learnMore', undefined, 'Learn more')}
          className={cn(
            'inline-flex size-5 shrink-0 translate-y-0.5 items-center justify-center rounded-full align-baseline text-muted-foreground outline-none hover:text-foreground focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 [&_svg]:size-4',
            className,
          )}
        >
          <InfoCircle aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-pretty">{children}</TooltipContent>
    </Tooltip>
  );
}

/** The quiet hint: `AlertMessage` in the neutral tone (one icon on the first line; more text goes into `details`, shown
 *  behind „Mehr anzeigen“, never a HelpHint inside). `tone` lifts it to info/warning when a hint matters more. */
export function Notice({
  children,
  details,
  action,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  details?: ReactNode;
  action?: ReactNode;
  tone?: AlertTone;
  className?: string;
}) {
  return (
    <AlertMessage tone={tone} details={details} action={action} className={className}>
      {children}
    </AlertMessage>
  );
}
