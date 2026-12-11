'use client';
import type { KeyboardEvent, ReactNode } from 'react';
import ArrowUp from 'reicon-react/icons/ArrowUp';
import Microphone from 'reicon-react/icons/Microphone';
import Stop from 'reicon-react/icons/Stop';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from './input-group.js';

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
      <InputGroupButton
        key="stop"
        size="icon-sm"
        variant="secondary"
        aria-label={stop.label}
        title={stop.label}
        onClick={stop.onClick}
      >
        <Stop aria-hidden="true" />
      </InputGroupButton>
    );
  const hasText = Boolean(value.trim());
  const talk = hasText ? undefined : voice;
  const action = talk ?? send;
  return (
    <InputGroupButton
      key={talk ? 'talk' : 'send'}
      size="icon-sm"
      variant="default"
      aria-label={action.label}
      title={action.hint ?? action.label}
      disabled={disabled || (talk ? talk.disabled : !hasText)}
      onClick={action.onClick}
    >
      {talk ? <Microphone aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
    </InputGroupButton>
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
 * Shift+Enter adds a line, one action at the right (send, voice or stop). It is an `InputGroup`
 * with a textarea, so its corners, border, focus ring and sizes are the theme's, like every field.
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
    <InputGroup data-disabled={disabled || undefined}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {top && (
        <InputGroupAddon align="block-start" className="flex-wrap">
          {top}
        </InputGroupAddon>
      )}
      {/* Grows with the text up to a limit, then scrolls inside. */}
      <InputGroupTextarea
        id={id}
        autoFocus={autoFocus}
        rows={2}
        maxLength={maxLength}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-48"
      />
      {/* Choices at the start, the status and the one action at the end; they wrap when narrow. */}
      <InputGroupAddon align="block-end" className="flex-wrap">
        {start}
        <div className="ms-auto flex items-center gap-2">
          {status && <InputGroupText role="status">{status}</InputGroupText>}
          <PromptAction
            value={value}
            disabled={disabled}
            send={{ label: sendLabel, onClick: send }}
            voice={voice}
            stop={stop}
          />
        </div>
      </InputGroupAddon>
    </InputGroup>
  );
}
