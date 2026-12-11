'use client';
import type { KeyboardEvent, ReactNode } from 'react';
import ArrowUp from 'reicon-react/icons/ArrowUp';
import Microphone from 'reicon-react/icons/Microphone';
import Stop from 'reicon-react/icons/Stop';
import { cn } from 'cn';
import { Button } from './button.js';

/** One button of a prompt: what it says to screen readers, an optional longer hint, what it does. */
export type PromptButton = { label: string; hint?: string; onClick(): void };

/** The single action at the right of a prompt: stop while an answer comes, else voice (empty box) or send. */
function PromptAction({
  value,
  send,
  voice,
  stop,
  disabled,
}: {
  value: string;
  send: PromptButton;
  voice?: PromptButton & { disabled?: boolean };
  stop?: PromptButton;
  disabled?: boolean;
}) {
  if (stop)
    return (
      <Button
        key="stop"
        type="button"
        size="icon-sm"
        variant="secondary"
        aria-label={stop.label}
        title={stop.label}
        onClick={stop.onClick}
      >
        <Stop aria-hidden="true" />
      </Button>
    );
  const hasText = Boolean(value.trim());
  const talk = hasText ? undefined : voice;
  const action = talk ?? send;
  return (
    <Button
      key={talk ? 'talk' : 'send'}
      type="button"
      size="icon-sm"
      aria-label={action.label}
      title={action.hint ?? action.label}
      disabled={disabled || (talk ? talk.disabled : !hasText)}
      onClick={action.onClick}
      className="duration-150 motion-safe:animate-in motion-safe:zoom-in-75"
    >
      {talk ? <Microphone aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
    </Button>
  );
}

export type PromptBoxProps = {
  id: string;
  /** For screen readers; the box shows the placeholder instead of a visible label. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Enter sends (Shift+Enter adds a line). */
  onSubmit: () => void;
  sendLabel: string;
  voice?: PromptButton & { disabled?: boolean };
  /** While an answer comes: the action becomes Stop. */
  stop?: PromptButton;
  status?: string;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  disabled?: boolean;
  /** A row above the text, such as the parts of a brief to pick. */
  top?: ReactNode;
  /** Controls at the start of the bottom bar, such as quick prompts or a model choice. */
  start?: ReactNode;
};

/**
 * The prompt of a chat or an AI field (from KnightCMS, 2026-12-11): a growing text box, Enter sends,
 * Shift+Enter adds a line, one action at the right (send, voice or stop). Callers say what the
 * action does; the theme sets the radius and the focus ring.
 */
export function PromptBox({
  id,
  label,
  value,
  onChange,
  onSubmit,
  sendLabel,
  voice,
  stop,
  status,
  placeholder,
  maxLength = 2000,
  autoFocus,
  disabled,
  top,
  start,
}: PromptBoxProps) {
  function send() {
    if (!disabled && !stop && value.trim()) onSubmit();
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };
  return (
    <div
      data-slot="prompt-box"
      className={cn(
        'border-(length:--border-width) border-input bg-background text-start transition-[color,box-shadow,border-color] focus-within:border-ring focus-within:ring-(length:--focus-ring-width) focus-within:ring-ring/50',
        disabled && 'opacity-60',
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {/* Hidden while `top` renders nothing, so no empty divider shows. */}
      {top && (
        <div className="flex flex-wrap items-center gap-1 border-b-(length:--border-width) border-border/70 px-2 py-1.5 empty:hidden">
          {top}
        </div>
      )}
      <textarea
        id={id}
        autoFocus={autoFocus}
        rows={2}
        maxLength={maxLength}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="block max-h-48 w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm outline-none field-sizing-content placeholder:text-muted-foreground disabled:cursor-not-allowed"
        style={{ minHeight: '3.5rem' }}
      />
      {/* Choices and the action wrap when the prompt is narrow. */}
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
        {start && (
          <div className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">{start}</div>
        )}
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          {status && (
            <span role="status" className="text-xs text-muted-foreground">
              {status}
            </span>
          )}
          <PromptAction
            value={value}
            disabled={disabled}
            send={{ label: sendLabel, onClick: send }}
            voice={voice}
            stop={stop}
          />
        </div>
      </div>
    </div>
  );
}
