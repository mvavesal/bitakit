import { getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { aiModels } from '@bitakit/ai';
import {
  assistantLimits,
  assistantTools,
  chatKeyPattern,
  fitted,
  instructionsOf,
  textOf,
  titleOf,
  type AssistantChatSummary,
  type AssistantHistory,
} from '../../index.js';

// assistant.history: each person's chats in the organization they have open (the request's own
// rows: `@@owner` and `@@person`, so no query here names an owner or a person), and what one answer
// needs – the model through `@bitakit/ai` (its gates refuse before the first word), the tools, the
// instructions and the save after the answer.

type Row = { id: string; key: string; title: string; messages: string; updatedAt: Date };
type Chats = {
  findMany(args: unknown): Promise<Row[]>;
  findFirst(args: unknown): Promise<Row | null>;
  create(args: unknown): Promise<Row>;
  update(args: unknown): Promise<Row>;
  updateMany(args: unknown): Promise<{ count: number }>;
  deleteMany(args: unknown): Promise<{ count: number }>;
};

const isUnique = (error: unknown) =>
  /unique|constraint/i.test(
    `${(error as { code?: string })?.code ?? ''} ${(error as Error)?.message ?? ''} ${String(
      (error as { cause?: { message?: string } })?.cause?.message ?? '',
    )}`,
  );
const parse = (text: string): unknown[] => {
  try {
    const value = JSON.parse(text) as unknown;
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

function create({ services, config }: ServerServiceContext): AssistantHistory {
  const chats = (ctx: RequestContext) =>
    (getService(services, database).as(ctx) as unknown as { assistantChat: Chats }).assistantChat;
  const ai = () => getService(services, aiModels);
  const option = <T>(name: string, fallback: T) => config.plugin.get<T>([name], fallback);
  const name = () => {
    const value = option<string>('name', 'AI assistant');
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : 'AI assistant';
  };
  const steps = () => {
    const value = Number(option<number>('steps', assistantLimits.steps));
    return Number.isFinite(value)
      ? Math.min(20, Math.max(1, Math.round(value)))
      : assistantLimits.steps;
  };
  const summary = (row: Pick<Row, 'key' | 'title' | 'updatedAt'>): AssistantChatSummary => ({
    id: row.key,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
  });
  const check = (key: string) => {
    if (typeof key !== 'string' || !chatKeyPattern.test(key))
      throw new OperationError('BAD_REQUEST', 'This is not a chat of the assistant.', {
        reason: 'ASSISTANT_NO_CHAT',
      });
  };
  const missing = () =>
    new OperationError('NOT_FOUND', 'This chat does not exist (any more).', {
      reason: 'ASSISTANT_NO_CHAT',
    });

  /** Keeps the newest chats of the person; the oldest beyond the limit leave. */
  const trim = async (ctx: RequestContext) => {
    const old = await chats(ctx).findMany({
      orderBy: { updatedAt: 'desc' },
      skip: assistantLimits.chats,
      select: { id: true },
    });
    if (old.length)
      await chats(ctx).deleteMany({ where: { id: { in: old.map((row) => row.id) } } });
  };

  const save = async (
    ctx: RequestContext,
    key: string,
    messages: readonly unknown[],
    options: { title?: string } = {},
  ) => {
    const kept = fitted(messages);
    if (!kept.length) return;
    const first = kept.find((message) => (message as { role?: string })?.role === 'user');
    const title = titleOf(options.title ?? '') || titleOf(textOf(first)) || 'Chat';
    const data = JSON.stringify(kept);
    const write = async () => {
      const found = await chats(ctx).findFirst({
        where: { key },
        select: { id: true, title: true },
      });
      if (found) {
        await chats(ctx).update({
          where: { id: found.id },
          data: { messages: data, ...(found.title ? {} : { title }) },
        });
        return false;
      }
      await chats(ctx).create({ data: { key, title, messages: data } });
      return true;
    };
    let created: boolean;
    try {
      created = await write();
    } catch (error) {
      // Two answers of one new chat at once (an approval sent while the first was saved).
      if (!isUnique(error)) throw error;
      created = await write();
    }
    if (created) await trim(ctx);
  };

  return {
    async about() {
      const connected = !!ai().connection();
      const starters = option<unknown>('starters', []);
      return {
        available: connected,
        ...(connected ? {} : { reason: 'AI_OFF' }),
        name: name(),
        starters: (Array.isArray(starters) ? starters : [])
          .filter((item): item is string => typeof item === 'string' && !!item.trim())
          .map((item) => item.trim().slice(0, 200))
          .slice(0, assistantLimits.starters),
        endpoint: option<string>('endpoint', '/api/ai-assistant') || '/api/ai-assistant',
      };
    },
    async list(ctx) {
      const rows = await chats(ctx).findMany({
        orderBy: { updatedAt: 'desc' },
        take: assistantLimits.chats,
        select: { key: true, title: true, updatedAt: true },
      });
      return rows.map(summary);
    },
    async get(ctx, key) {
      check(key);
      const row = await chats(ctx).findFirst({ where: { key } });
      if (!row) throw missing();
      return { ...summary(row), messages: parse(row.messages) };
    },
    async rename(ctx, key, title) {
      check(key);
      const clean = title.replace(/\s+/g, ' ').trim().slice(0, assistantLimits.title);
      if (!clean)
        throw new OperationError('BAD_REQUEST', 'Give the chat a name.', {
          reason: 'ASSISTANT_NO_TITLE',
        });
      const { count } = await chats(ctx).updateMany({ where: { key }, data: { title: clean } });
      if (!count) throw missing();
      const row = await chats(ctx).findFirst({
        where: { key },
        select: { key: true, title: true, updatedAt: true },
      });
      if (!row) throw missing();
      return summary(row);
    },
    async remove(ctx, key) {
      check(key);
      const { count } = await chats(ctx).deleteMany({ where: { key } });
      return { removed: count > 0 };
    },
    async save(ctx, key, messages, options) {
      check(key);
      await save(ctx, key, messages, options);
    },
    async open(ctx, input) {
      check(input.chat);
      const call = await ai().model(ctx, { feature: 'assistant' });
      // The first step's gates (rate, credits, limits) refuse here, before the answer starts.
      await call.admit();
      const tools = getService(services, assistantTools).list();
      return {
        call,
        tools,
        steps: steps(),
        instructions: instructionsOf({
          name: name(),
          instructions: option<string>('instructions', ''),
          locale: input.locale,
          today: ai().dayOf(Date.now()),
          screen: input.screen,
          hasTools: tools.length > 0,
        }),
        save: (messages) => save(ctx, input.chat, messages),
      };
    },
  };
}

export default defineService(create as never, {
  requires: ['data.database', 'ai.models'],
}) as ReturnType<typeof defineService<AssistantHistory>>;
