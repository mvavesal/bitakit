'use client';
import { useEffect, useRef, useState, type Ref } from 'react';
import { Button } from './button.js';
import Copy from 'reicon-react/icons/Copy';
import CopySuccess from 'reicon-react/icons/CopySuccess';
import { cn } from 'cn';
import { useTranslation } from '../../hooks/use-translation.js';

/** Writes text to the clipboard; false when the browser refuses (insecure origin, denied permission). */
async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * „Kopieren“: Copy turns into CopySuccess for two seconds, and a polite status region says what happened (also when the
 * browser refuses). `label` names what is copied for screen readers („Basis-URL kopieren“). With `text` the button shows its
 * word beside the icon, else it is an icon button with a tooltip.
 */
export function CopyButton({
  value,
  label,
  text,
  variant = 'ghost',
  size,
  className,
  onCopied,
  ref,
  icon: Idle = Copy,
}: {
  value: string;
  label: string;
  text?: boolean;
  /** The resting icon when what is copied is not plain text (a link: Link2); copied always shows CopySuccess. */
  icon?: typeof Copy;
  variant?: 'ghost' | 'outline' | 'secondary' | 'default';
  size?: 'sm' | 'icon-sm' | 'icon-xs' | 'default';
  className?: string;
  onCopied?(): void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const t = useTranslation();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    const ok = await writeClipboard(value);
    setState(ok ? 'copied' : 'failed');
    if (ok) onCopied?.();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  }
  const Icon = state === 'copied' ? CopySuccess : Idle;
  return (
    <>
      <Button
        ref={ref}
        type="button"
        variant={variant}
        size={size ?? (text ? 'sm' : 'icon-sm')}
        data-copied={state === 'copied' || undefined}
        onClick={() => void copy()}
        aria-label={text ? undefined : label}
        title={text ? undefined : label}
        className={cn(!text && 'text-muted-foreground', className)}
      >
        <Icon
          aria-hidden="true"
          className={state === 'copied' ? 'text-success-foreground' : undefined}
        />
        {text &&
          (state === 'copied'
            ? t('foundationUI.copy.copied', undefined, 'Copied')
            : t('foundationUI.copy.copy', undefined, 'Copy'))}
      </Button>
      <span role="status" className="sr-only">
        {state === 'copied'
          ? t('foundationUI.copy.copiedStatus', undefined, 'Copied to the clipboard.')
          : state === 'failed'
            ? t(
                'foundationUI.copy.failedStatus',
                undefined,
                'Copying is not possible – please select it and copy it yourself.',
              )
            : ''}
      </span>
    </>
  );
}

/** A value in mono type that one copies (a base URL, a path): truncated with the full value as tooltip, plus „Kopieren“. */
export function CopyValue({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1', className)}>
      <code title={value} className="min-w-0 truncate font-mono text-xs text-foreground">
        {value}
      </code>
      <CopyButton value={value} label={label} size="icon-xs" />
    </span>
  );
}

/**
 * A value one copies with one click on the whole field (a base URL), like an address bar: an optional `caption` at the start
 * („Basis-URL“), the value in mono – its `tail` (e.g. „/w/‹slug›“) always visible and emphasized while the rest truncates,
 * full value as tooltip – and a visible „Kopieren“ that rises on hover. A click copies and says „Kopiert“ (also to screen
 * readers); hover and the copied state stay clear in light and dark.
 */
export function CopyField({
  value,
  label,
  caption,
  tail,
  className,
}: {
  value: string;
  label: string;
  caption?: string;
  tail?: string;
  className?: string;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const t = useTranslation();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    setState((await writeClipboard(value)) ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  }
  const Icon = state === 'copied' ? CopySuccess : Copy;
  const keep = tail && value.endsWith(tail) ? tail : '';
  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        title={value}
        aria-label={`${label}: ${value}`}
        className={cn(
          'group/copy flex h-10 w-full min-w-0 items-center rounded-lg border-(length:--border-width) border-border bg-muted/50 p-1 text-left outline-none transition-colors hover:border-ring/60 hover:bg-accent focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 motion-reduce:transition-none',
          className,
        )}
      >
        {caption && (
          <span className="shrink-0 border-e-(length:--border-width) border-border px-2.5 text-xs text-muted-foreground">
            {caption}
          </span>
        )}
        <code className="flex min-w-0 flex-1 overflow-hidden px-2.5 font-mono text-xs">
          <span className="min-w-0 truncate text-muted-foreground">
            {keep ? value.slice(0, -keep.length) : value}
          </span>
          {keep && <span className="shrink-0 font-medium text-foreground">{keep}</span>}
        </code>
        <span
          className={cn(
            'flex h-full shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors group-hover/copy:bg-background group-hover/copy:text-foreground group-hover/copy:shadow-xs motion-reduce:transition-none',
            state === 'copied' &&
              'text-success-foreground group-hover/copy:text-success-foreground',
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" />
          <span className="max-sm:hidden">
            {state === 'copied'
              ? t('foundationUI.copy.copied', undefined, 'Copied')
              : t('foundationUI.copy.copy', undefined, 'Copy')}
          </span>
        </span>
      </button>
      <span role="status" className="sr-only">
        {state === 'copied'
          ? t('foundationUI.copy.copiedStatus', undefined, 'Copied to the clipboard.')
          : state === 'failed'
            ? t(
                'foundationUI.copy.failedStatus',
                undefined,
                'Copying is not possible – please select it and copy it yourself.',
              )
            : ''}
      </span>
    </>
  );
}
