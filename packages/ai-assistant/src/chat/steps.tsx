'use client';
import type { ReactNode } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  DetailsItem,
  DetailsList,
  StatusChip,
  type StatusTone,
} from '@bitakit/ui/components';
import Danger from 'reicon-react/icons/Danger';
import TickCircle from 'reicon-react/icons/TickCircle';
import Xmark from 'reicon-react/icons/Xmark';
import type { AssistantToolMetadata, AssistantToolResult } from '../index.js';

// One tool call in an answer: a status chip while it runs and when it is done, and a card asking
// the person before a change (the AI SDK's approval: Allow runs it, Decline tells the model no).
// Only shared parts: their looks are the theme's.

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

/** A step as a status chip: a pulse while it runs, else the outcome's icon and tone. */
function Line({
  icon,
  tone = 'neutral',
  children,
}: {
  icon?: ReactNode;
  tone?: StatusTone;
  children: ReactNode;
}) {
  return (
    <StatusChip tone={tone} pulse={!icon} className="max-w-full">
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </StatusChip>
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
        <Card size="sm" role="group" aria-label={title}>
          <CardHeader>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {say(
                'aiAssistant.approval.hint',
                undefined,
                'This changes something. Nothing happens until you allow it.',
              )}
            </CardDescription>
          </CardHeader>
          {facts.length > 0 && (
            <CardContent>
              <DetailsList>
                {facts.map(([label, value], index) => (
                  <DetailsItem key={`${label}-${index}`} label={label || '–'}>
                    <span className="min-w-0 break-words">{value}</span>
                  </DetailsItem>
                ))}
              </DetailsList>
            </CardContent>
          )}
          <CardFooter className="justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!id}
              onClick={() => id && onAnswer({ id, approved: false })}
            >
              <Xmark aria-hidden="true" />
              {say('aiAssistant.approval.decline', undefined, 'Decline')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!id}
              onClick={() => id && onAnswer({ id, approved: true })}
            >
              <TickCircle aria-hidden="true" />
              {say('aiAssistant.approval.allow', undefined, 'Allow')}
            </Button>
          </CardFooter>
        </Card>
      );
    }
    case 'approval-responded':
      return part.approval?.approved ? (
        <Line tone="info">{say('aiAssistant.step.allowed', { title }, `Allowed: ${title}`)}</Line>
      ) : (
        <Line icon={<Xmark aria-hidden="true" />}>
          {say('aiAssistant.step.declined', { title }, `Declined: ${title}`)}
        </Line>
      );
    case 'output-denied':
      return (
        <Line icon={<Xmark aria-hidden="true" />}>
          {say('aiAssistant.step.declined', { title }, `Declined: ${title}`)}
        </Line>
      );
    case 'output-error':
      return (
        <Line icon={<Danger aria-hidden="true" />} tone="error">
          {say('aiAssistant.step.failed', { title }, `Did not work: ${title}`)}
        </Line>
      );
    case 'output-available':
      return result && result.ok === false ? (
        <Line icon={<Danger aria-hidden="true" />} tone="error">
          {say('aiAssistant.step.failed', { title }, `Did not work: ${title}`)}
        </Line>
      ) : (
        <Line icon={<TickCircle aria-hidden="true" />} tone={meta.asks ? 'success' : 'neutral'}>
          {meta.asks
            ? say('aiAssistant.step.changed', { title }, `Done: ${title}`)
            : say('aiAssistant.step.read', { title }, `Looked up: ${title}`)}
        </Line>
      );
    default:
      return <Line>{say('aiAssistant.step.working', { title }, `Working: ${title}`)}</Line>;
  }
}
