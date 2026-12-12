'use client';
import { useCallback, useEffect, useState } from 'react';
import type { UIMessage } from 'ai';
import { useServiceState, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  SidePanel,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@bitakit/ui/components';
import ChatPlus from 'reicon-react/icons/ChatPlus';
import HistoryIcon from 'reicon-react/icons/History';
import type { AssistantAbout } from '../index.js';
import type { AssistantPanelApi, AssistantPanelState } from '../services/panel.js';
import { Conversation } from './conversation.js';
import { History } from './history.js';

// The assistant beside the page (docked; a full sheet on phones): the chat, and behind the clock
// the person's earlier chats. The head's two quiet buttons: earlier chats and a new chat.

const newChatId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`)
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 24);

type Chat = { id: string; messages: UIMessage[]; first?: string };

function HeadButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={pressed ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-pressed={pressed}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function AssistantPanel({
  panel,
  about,
  open,
  onOpenChange,
}: {
  panel: AssistantPanelApi;
  about: AssistantAbout;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const say = useTranslation();
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [chat, setChat] = useState<Chat>(() => ({ id: newChatId(), messages: [] }));
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [draft, setDraft] = useState<{ text: string; at: number } | null>(null);
  const prompt = useServiceState(
    'ai-assistant.panel' as never,
    (state: unknown) => (state as AssistantPanelState).prompt,
    null,
  ) as AssistantPanelState['prompt'];

  const startNew = useCallback((first?: string) => {
    setProblem(null);
    setView('chat');
    setChat({ id: newChatId(), messages: [], ...(first ? { first } : {}) });
  }, []);

  // A question another screen prepared (`ask`): a new chat asks it at once, otherwise it waits in the prompt.
  useEffect(() => {
    if (!prompt) return;
    panel.taken();
    if (prompt.send) startNew(prompt.text);
    else {
      setView('chat');
      setDraft({ text: prompt.text, at: prompt.at });
    }
  }, [prompt, panel, startNew]);

  const openChat = async (id: string) => {
    if (id === chat.id) {
      setView('chat');
      return;
    }
    setOpening(true);
    setProblem(null);
    try {
      const found = await panel.chat(id);
      setChat({ id: found.id, messages: found.messages as UIMessage[] });
      setView('chat');
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setOpening(false);
    }
  };

  const details = useCallback(() => panel.details(), [panel]);

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={about.name}
      docked
      phoneFull
      fill
      flush
      actions={
        <>
          <HeadButton
            label={say('aiAssistant.history.title', undefined, 'Earlier chats')}
            pressed={view === 'history'}
            onClick={() => setView((current) => (current === 'history' ? 'chat' : 'history'))}
          >
            <HistoryIcon aria-hidden="true" />
          </HeadButton>
          <HeadButton
            label={say('aiAssistant.newChat', undefined, 'New chat')}
            onClick={() => startNew()}
          >
            <ChatPlus aria-hidden="true" />
          </HeadButton>
        </>
      }
    >
      {problem && (
        <AlertMessage className="m-3" tone="error" onDismiss={() => setProblem(null)}>
          {problem}
        </AlertMessage>
      )}
      {opening ? (
        <div className="flex flex-col gap-3 p-4" aria-busy="true">
          <Skeleton className="ms-auto h-9 w-2/3" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="ms-auto h-9 w-1/2" />
        </div>
      ) : view === 'history' ? (
        <History
          panel={panel}
          current={chat.id}
          version={version}
          onOpen={(id) => void openChat(id)}
          onRemoved={(id) => id === chat.id && startNew()}
        />
      ) : !about.available ? (
        <AlertMessage
          className="m-4"
          tone="info"
          title={say('aiAssistant.off.title', undefined, 'No AI model yet')}
        >
          {say(
            'aiAssistant.off.text',
            undefined,
            'This app has no AI model connected. The assistant answers once one is set up.',
          )}
        </AlertMessage>
      ) : (
        <Conversation
          key={chat.id}
          chatId={chat.id}
          initial={chat.messages}
          about={about}
          details={details}
          first={chat.first}
          draft={draft}
          onSaved={() => setVersion((value) => value + 1)}
        />
      )}
    </SidePanel>
  );
}
