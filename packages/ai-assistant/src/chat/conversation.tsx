'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from 'ai';
import { useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Item,
  ItemContent,
  ItemTitle,
  PromptBox,
  ReplyText,
  StatusChip,
} from '@bitakit/ui/components';
import Sparkles from 'reicon-react/icons/Sparkles';
import type { AssistantAbout } from '../index.js';
import { isToolPart, ToolStep } from './steps.js';

// One chat: the messages, the prompt and the AI SDK's chat state. A new chat is a new component
// (the panel keys it by the chat's id), so nothing of an earlier chat leaks into it.

/** The refusal's own sentence from the route's JSON answer, else the stream's error text. */
function messageOf(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: { message?: unknown } };
    if (typeof parsed?.error?.message === 'string') return parsed.error.message;
  } catch {
    // Not JSON: the stream's own error text.
  }
  return error.message || 'The assistant did not answer.';
}

const locale = () =>
  (typeof document !== 'undefined' && document.documentElement.lang) ||
  (typeof navigator !== 'undefined' ? navigator.language : '') ||
  undefined;

export function Conversation({
  chatId,
  initial,
  about,
  details,
  first,
  draft,
  onSaved,
}: {
  chatId: string;
  initial: UIMessage[];
  about: AssistantAbout;
  /** The open page's facts, read when a question leaves. */
  details(): Record<string, unknown> | undefined;
  /** A question to ask at once (another screen opened the assistant with it). */
  first?: string;
  /** A question to put into the prompt, not sent. */
  draft?: { text: string; at: number } | null;
  /** After an answer: the history has a new or changed chat. */
  onSaved(): void;
}) {
  const say = useTranslation();
  const promptId = useId();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: about.endpoint,
        body: () => {
          const facts = details();
          return {
            ...(locale() ? { locale: locale()!.slice(0, 35) } : {}),
            screen: {
              path: window.location.pathname.slice(0, 500),
              title: document.title.slice(0, 200),
              ...(facts ? { details: facts } : {}),
            },
          };
        },
      }),
    [about.endpoint, details],
  );
  const { messages, sendMessage, status, stop, error, clearError, addToolApprovalResponse } =
    useChat({
      id: chatId,
      messages: initial,
      transport,
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
      onFinish: () => onSaved(),
    });
  const busy = status === 'submitted' || status === 'streaming';

  const ask = useCallback(
    (value: string) => {
      const question = value.trim();
      if (!question || busy) return;
      clearError();
      void sendMessage({ text: question });
      setText('');
    },
    [busy, clearError, sendMessage],
  );

  // A question another screen prepared: asked once when the chat opens, or put into the prompt.
  const asked = useRef(false);
  useEffect(() => {
    if (!first || asked.current) return;
    asked.current = true;
    void sendMessage({ text: first });
  }, [first, sendMessage]);
  useEffect(() => {
    if (draft?.text) setText(draft.text);
  }, [draft?.at, draft?.text]);

  // Follow the answer while it comes.
  const last = messages.at(-1);
  const size = last ? JSON.stringify(last.parts).length : 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, size, status]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col justify-center gap-4">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Sparkles aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>
                  {say('aiAssistant.welcome.title', undefined, 'How can I help?')}
                </EmptyTitle>
                <EmptyDescription>
                  {say(
                    'aiAssistant.welcome.text',
                    undefined,
                    'I can look things up in the app and, when you allow it, make changes for you.',
                  )}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
            {/* The app's starter questions as whole rows of the panel's width. */}
            {about.starters.length > 0 && (
              <ul
                className="flex flex-col gap-2"
                aria-label={say('aiAssistant.starters', undefined, 'Questions to start with')}
              >
                {about.starters.map((starter) => (
                  <li key={starter}>
                    <Item asChild variant="outline" size="sm">
                      <button type="button" onClick={() => ask(starter)}>
                        <ItemContent className="min-w-0">
                          <ItemTitle>{starter}</ItemTitle>
                        </ItemContent>
                      </button>
                    </Item>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message) =>
              message.role === 'user' ? (
                <Item
                  key={message.id}
                  variant="muted"
                  size="sm"
                  className="ms-auto w-fit max-w-5/6"
                >
                  <ItemContent className="min-w-0 break-words whitespace-pre-wrap">
                    {message.parts
                      .filter((part) => part.type === 'text')
                      .map((part) => (part as { text: string }).text)
                      .join('\n')}
                  </ItemContent>
                </Item>
              ) : (
                <div key={message.id} className="flex flex-col gap-2">
                  {message.parts.map((part, index) =>
                    part.type === 'text' ? (
                      (part as { text: string }).text ? (
                        <ReplyText key={index} text={(part as { text: string }).text} />
                      ) : null
                    ) : isToolPart(part) ? (
                      <ToolStep
                        key={part.toolCallId}
                        part={part}
                        onAnswer={({ id, approved }) =>
                          void addToolApprovalResponse({ id, approved })
                        }
                      />
                    ) : null,
                  )}
                </div>
              ),
            )}
          </div>
        )}
        {status === 'submitted' && (
          <StatusChip tone="neutral" pulse className="mt-4">
            {say('aiAssistant.thinking', undefined, 'Thinking…')}
          </StatusChip>
        )}
        {error && (
          <AlertMessage
            className="mt-4"
            tone="error"
            title={say('aiAssistant.failed', undefined, 'No answer')}
            onDismiss={clearError}
          >
            {messageOf(error)}
          </AlertMessage>
        )}
        <div ref={end} />
      </div>
      <div className="shrink-0 p-3">
        <PromptBox
          id={promptId}
          label={say('aiAssistant.prompt.label', { name: about.name }, `Ask ${about.name}`)}
          placeholder={say(
            'aiAssistant.prompt.placeholder',
            { name: about.name },
            `Ask ${about.name}…`,
          )}
          value={text}
          onChange={setText}
          onSubmit={() => ask(text)}
          sendLabel={say('aiAssistant.prompt.send', undefined, 'Send')}
          stop={
            busy
              ? {
                  label: say('aiAssistant.prompt.stop', undefined, 'Stop'),
                  onClick: () => void stop(),
                }
              : undefined
          }
          autoFocus
        />
      </div>
    </div>
  );
}
