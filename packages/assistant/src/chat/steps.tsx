'use client';
import type { ReactNode } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  Button,
  cardSurface,
  DetailsItem,
  DetailsList,
  Spinner,
} from '@bitakit/ui/components';
import Danger from 'reicon-react/icons/Danger';
import TickCircle from 'reicon-react/icons/TickCircle';
import Xmark from 'reicon-react/icons/Xmark';
import Edit2 from 'reicon-react/icons/Edit2';
import { cn } from 'cn';
import type { AssistantToolMetadata, AssistantToolResult } from '../index.js';

// One tool call in an answer: a quiet line while it runs and when it is done, and a card asking
// the person before a change (the AI SDK's approval: Allow runs it, Decline tells the model no).

export type ToolPart = {
  type: string;
  toolName?: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  toolMetadata?: unknown;
  approval?: { id: string; approved?: boolean; reason?: string };
};

export const isToolPart = (part: { type: string }): part is ToolPart =>
  part.type === 'dynamic-tool' || part.type.startsWith('tool-');

const nameOf = (part: ToolPart) => part.toolName ?? part.type.replace(/^tool-/, '');
/** A readable fallback when an older chat has no title: `notes_add` → "Notes add". */
const readable = (name: string) => {
  const words = name.replace(/[_.-]+/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
};
const metadataOf = (part: ToolPart): Partial<AssistantToolMetadata> =>
  part.toolMetadata && typeof part.toolMetadata === 'object'
    ? (part.toolMetadata as Partial<AssistantToolMetadata>)
    : {};

/** The facts of a tool's input, one level deep, short enough for a card. */
function factsOf(input: unknown): [string, string][] {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return input === undefined ? [] : [['', short(input)]];
  return Object.entries(input as Record<string, unknown>)
    .filter(([, value]) => value !== undefined)
    .slice(0, 12)
    .map(([key, value]) => [readable(key), short(value)]);
}
function short(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 300 ? `${text.slice(0, 299)}…` : text;
}

function Line({ icon, children, tone }: { icon: ReactNode; children: ReactNode; tone?: 'error' }) {
  return (
    <p
      className={cn(
        'flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0',
        tone === 'error' && 'text-destructive',
      )}
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </p>
  );
}

export function ToolStep({
  part,
  onAnswer,
}: {
  part: ToolPart;
  onAnswer(answer: { id: string; approved: boolean }): void;
}) {
  const say = useTranslation();
  const meta = metadataOf(part);
  const title = meta.title ?? readable(nameOf(part));
  const result = part.output as AssistantToolResult | undefined;
  switch (part.state) {
    case 'approval-requested': {
      const facts = factsOf(part.input);
      const id = part.approval?.id;
      return (
        <div className={cn(cardSurface, 'flex flex-col gap-3 p-3')} role="group" aria-label={title}>
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 text-muted-foreground [&_svg]:size-4">
              <Edit2 aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-sm font-medium">{title}</p>
              <p className="text-xs text-muted-foreground">
                {say(
                  'assistant.approval.hint',
                  undefined,
                  'This changes something. Nothing happens until you allow it.',
                )}
              </p>
            </div>
          </div>
          {facts.length > 0 && (
            <DetailsList className="gap-x-4 gap-y-1.5 text-xs">
              {facts.map(([label, value], index) => (
                <DetailsItem key={`${label}-${index}`} label={label || '–'}>
                  <span className="break-words">{value}</span>
                </DetailsItem>
              ))}
            </DetailsList>
          )}
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!id}
              onClick={() => id && onAnswer({ id, approved: false })}
            >
              <Xmark aria-hidden="true" />
              {say('assistant.approval.decline', undefined, 'Decline')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!id}
              onClick={() => id && onAnswer({ id, approved: true })}
            >
              <TickCircle aria-hidden="true" />
              {say('assistant.approval.allow', undefined, 'Allow')}
            </Button>
          </div>
        </div>
      );
    }
    case 'approval-responded':
      return part.approval?.approved ? (
        <Line icon={<Spinner aria-hidden="true" />}>
          {say('assistant.step.allowed', { title }, `Allowed: ${title}`)}
        </Line>
      ) : (
        <Line icon={<Xmark aria-hidden="true" />}>
          {say('assistant.step.declined', { title }, `Declined: ${title}`)}
        </Line>
      );
    case 'output-denied':
      return (
        <Line icon={<Xmark aria-hidden="true" />}>
          {say('assistant.step.declined', { title }, `Declined: ${title}`)}
        </Line>
      );
    case 'output-error':
      return (
        <Line icon={<Danger aria-hidden="true" />} tone="error">
          {say('assistant.step.failed', { title }, `Did not work: ${title}`)}
        </Line>
      );
    case 'output-available':
      return result && result.ok === false ? (
        <Line icon={<Danger aria-hidden="true" />} tone="error">
          {say('assistant.step.failed', { title }, `Did not work: ${title}`)}
        </Line>
      ) : (
        <Line icon={<TickCircle aria-hidden="true" />}>
          {meta.asks
            ? say('assistant.step.changed', { title }, `Done: ${title}`)
            : say('assistant.step.read', { title }, `Looked up: ${title}`)}
        </Line>
      );
    default:
      return (
        <Line icon={<Spinner aria-hidden="true" />}>
          {say('assistant.step.working', { title }, `Working: ${title}`)}
        </Line>
      );
  }
}
