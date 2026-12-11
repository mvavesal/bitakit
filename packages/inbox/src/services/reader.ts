import { defineService } from '@bitakit/core';
import type { NotificationPage, NotificationTopicView } from '../index.js';

/** The signed-in person's inbox as the screens call it (`inbox.reader`). */
export type InboxReader = {
  list(input?: {
    filter?: 'all' | 'unread';
    page?: number;
    pageSize?: number;
  }): Promise<NotificationPage>;
  unread(): Promise<{ unread: number }>;
  read(input: { all: true } | { ids: string[] }): Promise<{ changed: number }>;
  topics(): Promise<{ topics: NotificationTopicView[] }>;
};

export default defineService(({ remote }): InboxReader => {
  const api = (): InboxReader => {
    const found = (remote as unknown as Record<string, InboxReader | undefined>).inbox;
    if (!found?.list)
      throw new Error(
        "The inbox operations are not published: add 'inbox.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    list: (input = {}) => api().list(input),
    unread: () => api().unread(),
    read: (input) => api().read(input),
    topics: () => api().topics(),
  };
});
