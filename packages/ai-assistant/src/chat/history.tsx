'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Input,
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
  Skeleton,
} from '@bitakit/ui/components';
import Edit2 from 'reicon-react/icons/Edit2';
import Messages from 'reicon-react/icons/Messages';
import More from 'reicon-react/icons/More';
import TickCircle from 'reicon-react/icons/TickCircle';
import Trash4 from 'reicon-react/icons/Trash4';
import Xmark from 'reicon-react/icons/Xmark';
import type { AssistantChatSummary } from '../index.js';
import type { AssistantPanelApi } from '../services/panel.js';

// The person's chats in this organization, the newest first: open one, rename it, delete it.

const when = (iso: string, locale?: string) => {
  const date = new Date(iso);
  const days = Math.round((date.getTime() - Date.now()) / 86_400_000);
  if (Math.abs(days) < 1)
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  if (Math.abs(days) < 7)
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
};

export function History({
  panel,
  current,
  version,
  onOpen,
  onRemoved,
}: {
  panel: AssistantPanelApi;
  current: string;
  /** Changes when a chat was saved, so the list reads again. */
  version: number;
  onOpen(id: string): void;
  onRemoved(id: string): void;
}) {
  const say = useTranslation();
  const [chats, setChats] = useState<AssistantChatSummary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [removing, setRemoving] = useState<AssistantChatSummary | null>(null);
  const locale =
    typeof document !== 'undefined' ? document.documentElement.lang || undefined : undefined;

  const load = useCallback(() => {
    setProblem(null);
    panel.chats().then(setChats, (error: Error) => {
      setChats([]);
      setProblem(error.message);
    });
  }, [panel]);
  useEffect(load, [load, version]);

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renaming?.title.trim()) return;
    try {
      const saved = await panel.rename(renaming.id, renaming.title);
      setChats((list) => list?.map((chat) => (chat.id === saved.id ? saved : chat)) ?? null);
      setRenaming(null);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  if (!chats)
    return (
      <div className="flex flex-col gap-2 p-4" aria-busy="true">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto p-2">
      {problem && (
        <AlertMessage className="m-2" tone="error" onDismiss={() => setProblem(null)}>
          {problem}
        </AlertMessage>
      )}
      {chats.length === 0 ? (
        <Empty className="my-auto">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Messages aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{say('aiAssistant.history.empty', undefined, 'No chats yet')}</EmptyTitle>
            <EmptyDescription>
              {say(
                'aiAssistant.history.emptyText',
                undefined,
                'Your questions and the answers stay here, only for you.',
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {chats.map((chat) =>
            renaming?.id === chat.id ? (
              <li key={chat.id}>
                <Item asChild size="xs" className="flex-nowrap">
                  <form onSubmit={rename}>
                    <Input
                      autoFocus
                      aria-label={say('aiAssistant.history.name', undefined, 'Name of the chat')}
                      value={renaming.title}
                      maxLength={80}
                      onChange={(event) => setRenaming({ id: chat.id, title: event.target.value })}
                      onKeyDown={(event) => event.key === 'Escape' && setRenaming(null)}
                    />
                    {/* Default sizes: the field and both buttons share one height. */}
                    <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                      <Xmark aria-hidden="true" />
                      {say('aiAssistant.history.cancel', undefined, 'Cancel')}
                    </Button>
                    <Button type="submit" disabled={!renaming.title.trim()}>
                      <TickCircle aria-hidden="true" />
                      {say('aiAssistant.history.save', undefined, 'Save')}
                    </Button>
                  </form>
                </Item>
              </li>
            ) : (
              <li key={chat.id} className="flex items-center gap-1">
                <Item
                  asChild
                  size="xs"
                  variant={chat.id === current ? 'muted' : 'default'}
                  className="min-w-0 flex-1"
                >
                  <button
                    type="button"
                    aria-current={chat.id === current || undefined}
                    onClick={() => onOpen(chat.id)}
                  >
                    <ItemContent className="min-w-0">
                      <ItemTitle>{chat.title || 'Chat'}</ItemTitle>
                      <ItemDescription>{when(chat.updatedAt, locale)}</ItemDescription>
                    </ItemContent>
                  </button>
                </Item>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={say('aiAssistant.history.more', undefined, 'More')}
                    >
                      <More aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => setRenaming({ id: chat.id, title: chat.title })}
                    >
                      <Edit2 aria-hidden="true" />
                      {say('aiAssistant.history.rename', undefined, 'Rename')}
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(chat)}>
                      <Trash4 aria-hidden="true" />
                      {say('aiAssistant.history.delete', undefined, 'Delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ),
          )}
        </ul>
      )}
      <ConfirmDialog
        request={
          removing
            ? {
                title: say('aiAssistant.history.deleteTitle', undefined, 'Delete this chat?'),
                description: say(
                  'aiAssistant.history.deleteText',
                  { title: removing.title },
                  `“${removing.title || 'Chat'}” and its answers are deleted for good.`,
                ),
                destructive: true,
                confirm: say('aiAssistant.history.delete', undefined, 'Delete'),
              }
            : null
        }
        onAnswer={async (accepted) => {
          const chat = removing;
          setRemoving(null);
          if (!accepted || !chat) return;
          try {
            await panel.remove(chat.id);
            setChats((list) => list?.filter((item) => item.id !== chat.id) ?? null);
            onRemoved(chat.id);
          } catch (error) {
            setProblem((error as Error).message);
          }
        }}
      />
    </div>
  );
}
