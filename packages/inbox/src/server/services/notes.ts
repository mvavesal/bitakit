import {
  defineContract,
  findService,
  getService,
  serviceKey,
  type RequestContext,
} from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import {
  channelsFor,
  filledNotificationText,
  notificationLimits,
  notificationText,
  notificationTones,
  safeNotificationLink,
  triggersOf,
  type NotificationChannel,
  type NotificationChoices,
  type NotificationFact,
  type NotificationNote,
  type NotificationPage,
  type NotificationText,
  type NotificationTopicDefinition,
  type NotificationTopicView,
  type NotificationTrigger,
  type NotificationView,
} from '../../index.js';

// The inbox. Rows are written only here, by trusted code, for the recipients a note names: user
// ids, or an audience the app registered (verified membership, never ids from a request).
// Reading is the reader's own rows in their active organization: the database shows a request
// nothing else (`@@owner`, `@@person` in the model file).

type Row = {
  id: string;
  organizationId: string;
  recipientId: string;
  topic: string;
  tone: string;
  title: string;
  body: string;
  link: string;
  actorId: string | null;
  actorName: string | null;
  groupKey: string | null;
  count: number;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
type Where = Partial<Pick<Row, 'organizationId' | 'recipientId' | 'groupKey'>> & {
  id?: string | { in: string[] };
  readAt?: null;
  updatedAt?: { lt: Date };
};
type Rows = {
  findMany(args: {
    where?: Where;
    orderBy?: { updatedAt: 'desc' };
    skip?: number;
    take?: number;
  }): Promise<Row[]>;
  findFirst(args: { where: Where }): Promise<Row | null>;
  count(args: { where?: Where }): Promise<number>;
  create(args: { data: Partial<Row> }): Promise<Row>;
  update(args: { where: { id: string }; data: Partial<Row> }): Promise<Row>;
  updateMany(args: { where: Where; data: Partial<Row> }): Promise<{ count: number }>;
  deleteMany(args: { where: Where }): Promise<{ count: number }>;
};
type Tables = { notification: unknown };
const rowsOf = (db: unknown) => (db as Tables).notification as Rows;

/** A person's address for the email channel. */
export type PersonForEmail = { email: string; name?: string; locale?: string | null };
export type NotifyResult = { recipients: number; written: number; emailed: number };

// Two neighbours the inbox uses when the app has them, read by name so neither is required:
// the stored choices of people (`@bitakit/server-settings`) and the app's system emails
// (`@bitakit/email`).
const settingsStore = serviceKey<{
  values(
    scope: 'user',
    ownerIds: readonly string[],
    keys: readonly string[],
  ): Promise<Map<string, Record<string, unknown>>>;
}>('server-settings.store');
const systemEmails = defineContract('system-emails').of<{
  readonly address?: string;
  send(request: {
    id: string;
    to: string;
    values: Record<string, string | null>;
    locale?: readonly (string | null | undefined)[];
    scope?: { organizationId: string };
  }): Promise<unknown>;
}>();
const optional = <T>(read: () => T): T | undefined => {
  try {
    return read();
  } catch {
    return undefined;
  }
};

const choicesKey = 'inbox.topics';
const stored = (value: NotificationText | string | null | undefined): string => {
  if (!value) return '';
  const text = notificationText(value);
  return JSON.stringify({
    text: text.text.slice(0, notificationLimits.text),
    ...(text.key ? { key: text.key } : {}),
    ...(text.values ? { values: text.values } : {}),
  });
};
const read = (value: string): NotificationText | null => {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as NotificationText).text === 'string'
    )
      return parsed as NotificationText;
  } catch {
    // An unreadable text shows as nothing.
  }
  return null;
};
const view = (row: Row): NotificationView => ({
  id: row.id,
  topic: row.topic,
  tone: (notificationTones as readonly string[]).includes(row.tone)
    ? (row.tone as NotificationView['tone'])
    : 'neutral',
  title: read(row.title) ?? { text: '' },
  body: read(row.body),
  link: safeNotificationLink(row.link),
  actor: row.actorId ? { id: row.actorId, name: row.actorName ?? '' } : null,
  count: row.count,
  read: !!row.readAt,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
const sameTrigger = (a: NotificationTrigger, b: NotificationTrigger) =>
  'operation' in a
    ? 'operation' in b && a.operation === b.operation
    : 'event' in a
      ? 'event' in b && a.event === b.event
      : 'service' in b && a.service === b.service && a.method === b.method;

/** The assistant's tool list, when the assistant is installed (an optional neighbour). */
const assistantTools = serviceKey<{ offer(ids: readonly string[]): () => void }>('assistant.tools');

const create = ({
  services,
  events,
  onStart,
  onStop,
}: {
  services: object;
  events: { on(name: never, handler: never): () => void };
  onStart(run: () => void): void;
  onStop(run: () => void): void;
}) => {
  const data = () => getService(services, database);
  let withdraw: (() => void) | undefined;
  // The assistant may read the person's own notifications (as the person).
  onStart(() => {
    withdraw = findService(services, assistantTools)?.offer(['inbox.list', 'inbox.unread']);
  });
  onStop(() => withdraw?.());
  const topics = new Map<string, { plugin: string; definition: NotificationTopicDefinition }>();
  const audiences = new Map<string, (scope: { organizationId: string }) => Promise<string[]>>();
  let peopleOf:
    | ((organizationId: string, ids: readonly string[]) => Promise<Map<string, PersonForEmail>>)
    | undefined;

  const recipientsOf = async (note: NotificationNote): Promise<string[]> => {
    let ids: readonly string[];
    if (typeof note.recipients === 'string') {
      const audience = audiences.get(note.recipients);
      if (!audience) throw new Error(`No audience "${note.recipients}" is known to the inbox.`);
      ids = await audience({ organizationId: note.organizationId });
    } else ids = note.recipients;
    return [...new Set(ids)].filter((id) => id && id !== note.skip).slice(0, 1000);
  };
  const choicesOf = async (ids: readonly string[]) => {
    const store = optional(() => getService(services, settingsStore));
    const found = store ? await store.values('user', ids, [choicesKey]) : new Map();
    return (id: string) => found.get(id)?.[choicesKey] as NotificationChoices | undefined;
  };

  const service = {
    /** Makes a plugin's topic known (the installer of the file kind calls it). Returns its removal. */
    register(id: string, definition: NotificationTopicDefinition): () => void {
      if (topics.has(id)) throw new Error(`Duplicate notification topic "${id}".`);
      topics.set(id, { plugin: id.split('.')[0] ?? '', definition });
      const stops = triggersOf(definition)
        .filter((on): on is { event: string } => 'event' in on)
        .map(({ event }) =>
          events.on(
            event as never,
            ((fired: { data?: unknown }) => {
              void service.dispatch({ event }, { event, data: fired?.data });
            }) as never,
          ),
        );
      return () => {
        topics.delete(id);
        for (const stop of stops) stop();
      };
    },
    /** The topics, as the settings page shows them. */
    topics(): NotificationTopicView[] {
      return [...topics.entries()]
        .map(([id, { plugin, definition }]) => ({
          id,
          plugin,
          section: definition.section ?? plugin,
          label: definition.label,
          description: definition.description ?? '',
          defaults: [...definition.defaults],
        }))
        .sort((a, b) => a.section.localeCompare(b.section) || a.label.localeCompare(b.label));
    },
    /** Whether any topic waits for this trigger (a listener asks before it builds a fact). */
    waitsFor(trigger: NotificationTrigger): boolean {
      for (const { definition } of topics.values())
        if (triggersOf(definition).some((on) => sameTrigger(on, trigger))) return true;
      return false;
    },
    /**
     * Hands a fact to the topics that wait for it. Never throws: a topic that fails is logged by
     * its id, and what happened is not undone because telling someone failed.
     */
    async dispatch(trigger: NotificationTrigger, fact: NotificationFact): Promise<void> {
      for (const [id, { definition }] of topics) {
        if (!triggersOf(definition).some((on) => sameTrigger(on, trigger))) continue;
        try {
          const built = await definition.build(fact, { services });
          const notes: readonly NotificationNote[] = !built
            ? []
            : Array.isArray(built)
              ? built
              : [built as NotificationNote];
          for (const note of notes)
            await service.notify({ tone: definition.tone, ...note, topic: id });
        } catch (error) {
          console.error(`[bitakit] Notification topic "${id}" failed.`, error);
        }
      }
    },
    /**
     * Tells people. With `topic`, each person gets it where they chose (default: the topic's
     * own); without, in the app. Trusted: `recipients` must come from verified membership.
     */
    async notify(note: NotificationNote & { topic?: string }): Promise<NotifyResult> {
      const topic = note.topic ? topics.get(note.topic) : undefined;
      const recipients = await recipientsOf(note);
      const result: NotifyResult = { recipients: recipients.length, written: 0, emailed: 0 };
      if (!recipients.length) return result;
      const choice = topic ? await choicesOf(recipients) : undefined;
      const allowed = note.channels ?? (topic ? ['app', 'email'] : ['app']);
      const wants = (id: string, channel: NotificationChannel) =>
        allowed.includes(channel) &&
        (!topic ||
          channelsFor(choice?.(id), {
            id: note.topic!,
            defaults: topic.definition.defaults,
          }).includes(channel));
      const title = stored(note.title);
      const body = stored(note.body);
      const link = safeNotificationLink(note.link);
      const tone = note.tone && notificationTones.includes(note.tone) ? note.tone : 'neutral';
      const rows = rowsOf(data().trusted);
      for (const recipientId of recipients) {
        if (!wants(recipientId, 'app')) continue;
        const open = note.groupKey
          ? await rows.findFirst({
              where: {
                organizationId: note.organizationId,
                recipientId,
                groupKey: note.groupKey,
                readAt: null,
              },
            })
          : null;
        if (open)
          await rows.update({
            where: { id: open.id },
            data: { title, body, link, tone, count: open.count + 1 },
          });
        else
          await rows.create({
            data: {
              organizationId: note.organizationId,
              recipientId,
              topic: note.topic ?? '',
              tone,
              title,
              body,
              link,
              actorId: note.actor?.id ?? null,
              actorName: note.actor?.name ?? null,
              groupKey: note.groupKey ?? null,
            },
          });
        result.written += 1;
      }
      const byEmail = recipients.filter((id) => wants(id, 'email'));
      const emails = byEmail.length
        ? optional(() => getService(services, systemEmails))
        : undefined;
      if (emails && peopleOf) {
        const people = await peopleOf(note.organizationId, byEmail);
        const address = emails.address;
        const absolute =
          link && address ? optional(() => new URL(link, address).toString()) : undefined;
        for (const id of byEmail) {
          const person = people.get(id);
          if (!person?.email) continue;
          try {
            const sent = await emails.send({
              id: 'inbox.notification',
              to: person.email,
              values: {
                title: filledNotificationText(notificationText(note.title)),
                body: note.body ? filledNotificationText(notificationText(note.body)) : null,
                link: absolute ?? null,
              },
              locale: [person.locale],
              scope: { organizationId: note.organizationId },
            });
            if (sent) result.emailed += 1;
          } catch (error) {
            // By topic only: never the address.
            console.error(`[bitakit] Notification email "${note.topic ?? 'note'}" failed.`, error);
          }
        }
      }
      return result;
    },
    /** Names a group of people a note may go to, such as `organization-managers`. */
    audience(name: string, members: (scope: { organizationId: string }) => Promise<string[]>) {
      audiences.set(name, members);
      return () => {
        if (audiences.get(name) === members) audiences.delete(name);
      };
    },
    /** Says how the inbox finds people's addresses; without it nothing goes out by email. */
    people(find: NonNullable<typeof peopleOf>) {
      peopleOf = find;
    },

    /** The reader's own notes in their organization, newest first. */
    async list(
      ctx: RequestContext,
      input: { filter?: 'all' | 'unread'; page?: number; pageSize?: number } = {},
    ): Promise<NotificationPage> {
      const page = Math.max(1, Math.floor(input.page ?? 1));
      const pageSize = Math.min(notificationLimits.pageSize, Math.max(1, input.pageSize ?? 20));
      if (!ctx.user || !ctx.organization) return { items: [], total: 0, unread: 0, page, pageSize };
      const rows = rowsOf(data().as(ctx));
      const where: Where = input.filter === 'unread' ? { readAt: null } : {};
      const [items, total, unread] = await Promise.all([
        rows.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        rows.count({ where }),
        rows.count({ where: { readAt: null } }),
      ]);
      return { items: items.map(view), total, unread, page, pageSize };
    },
    /** How many notes the reader has not read. */
    async unread(ctx: RequestContext): Promise<number> {
      if (!ctx.user || !ctx.organization) return 0;
      return rowsOf(data().as(ctx)).count({ where: { readAt: null } });
    },
    /** Marks the reader's own notes read: the named ones, or all. Answers how many changed. */
    async markRead(ctx: RequestContext, ids: readonly string[] | 'all'): Promise<number> {
      if (!ctx.user || !ctx.organization) return 0;
      const where: Where = { readAt: null, ...(ids === 'all' ? {} : { id: { in: [...ids] } }) };
      return (await rowsOf(data().as(ctx)).updateMany({ where, data: { readAt: new Date() } }))
        .count;
    },
    /** Trusted: removes notes not touched for `days` (default 90). A scheduler calls it. */
    async cleanup(days: number = notificationLimits.retentionDays): Promise<number> {
      const before = new Date(Date.now() - days * 86_400_000);
      return (await rowsOf(data().trusted).deleteMany({ where: { updatedAt: { lt: before } } }))
        .count;
    },
  };
  return service;
};

export type Inbox = ReturnType<typeof create>;
export default defineService(create as never, { requires: ['data.database'] }) as ReturnType<
  typeof defineService<Inbox>
>;
