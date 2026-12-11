'use client';
import { useState, type ReactNode } from 'react';
import { Button } from './button.js';
import Danger from 'reicon-react/icons/Danger';
import InfoCircle from 'reicon-react/icons/InfoCircle';
import TickCircle from 'reicon-react/icons/TickCircle';
import Warning from 'reicon-react/icons/Warning';
import Xmark from 'reicon-react/icons/Xmark';
import { cn } from 'cn';
import { Alert, AlertAction, AlertDescription, AlertTitle } from './alert.js';
import { useTranslation } from '../../hooks/use-translation.js';

export type AlertTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
const variants = {
  neutral: 'muted',
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'destructive',
} as const;
const icons = {
  neutral: InfoCircle,
  info: InfoCircle,
  success: TickCircle,
  warning: Warning,
  error: Danger,
} as const;

/**
 * The one message box, from a quiet hint to an error (ReUI Alert, tone colours from the central
 * `--alert-*` tokens; `neutral` is the muted surface of `Notice`). One icon only, on the first text line; an optional bold
 * `title`, the body sentence, `details` behind an inline „Mehr anzeigen“ (never a second „i“ or a tooltip), an optional
 * `action` (e.g. „Erneut laden“, „Grenze ändern“) and, with `onDismiss`, an Xmark to hide it. Errors are announced
 * (role alert), warnings and confirmations politely (status), neutral hints not at all. A list of messages is a stack of these.
 */
export function AlertMessage({
  tone = 'error',
  title,
  children,
  details,
  action,
  onDismiss,
  className,
}: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  details?: ReactNode;
  action?: ReactNode;
  onDismiss?(): void;
  className?: string;
}) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const Icon = icons[tone];
  const more = details ? (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
      className="font-medium whitespace-nowrap text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
    >
      {open
        ? t('foundationUI.alert.showLess', undefined, 'Show less')
        : t('foundationUI.alert.showMore', undefined, 'Show more')}
    </button>
  ) : null;
  return (
    <Alert
      variant={variants[tone]}
      role={tone === 'error' ? 'alert' : tone === 'neutral' ? undefined : 'status'}
      // The icon sits on the first line (20 px): top-aligned and nudged down 2 px, whether one line or many follow.
      className={cn('items-start [&>svg]:translate-y-0.5', onDismiss && 'pr-10', className)}
    >
      <Icon aria-hidden="true" />
      {title && <AlertTitle className="line-clamp-none">{title}</AlertTitle>}
      {(children || details) && (
        <AlertDescription
          className={cn('[&_p]:leading-5', !title && tone !== 'neutral' && 'text-foreground')}
        >
          {children ? (
            <p className="[overflow-wrap:anywhere]">
              {children}
              {more && <> {more}</>}
            </p>
          ) : (
            more
          )}
          {open && <div className="w-full text-pretty whitespace-pre-line">{details}</div>}
        </AlertDescription>
      )}
      {action && <AlertAction>{action}</AlertAction>}
      {onDismiss && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('foundationUI.alert.dismiss', undefined, 'Dismiss')}
          title={t('foundationUI.alert.dismiss', undefined, 'Dismiss')}
          onClick={onDismiss}
          className="absolute top-1.5 right-1.5 text-muted-foreground"
        >
          <Xmark aria-hidden="true" />
        </Button>
      )}
    </Alert>
  );
}
