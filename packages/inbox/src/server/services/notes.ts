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
  type InboxPlaces,
  type NotificationChannel,
  type NotificationChoices,
  type NotificationFact,
  type NotificationNote,
  type NotificationPage,
  type NotificationPlace,
  type NotificationPlaceChoices,
  type NotificationText,
  type NotificationTopicDefinition,
  type NotificationTopicView,
  type NotificationTrigger,
  type NotificationView,
} from '../../index.js';

// The inbox. Rows are written only here, by trusted code, for the recipients a note names: user
// ids, or an audience the app registered (verified membership, never ids from a request).
// Reading is the reader's own rows in their active organization: the database shows a request
// nothing else (`@@owner`, `@@person` in the model file). In an app with places (`addPlaces`), a
// note about a place reaches only people who may open it now, and shows only while they still may.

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
  place: string;
  count: number;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
type Where = Partial<Pick<Row, 'organizationId' | 'recipientId' | 'groupKey' | 'place'>> & {
  id?: string | { in: string[] };
  readAt?: null;
  updatedAt?: { lt: Date };
  OR?: { place: string | { in: string[] } }[];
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
/**
 * One note's email, for an app that sends mail its own way (`emails`). `values` are the system
 * email `inbox.notification`'s (English); `path` is the note's in-app link.
 */
export type NoteEmail = {
  id: 'inbox.notification';
  to: string;
  values: { title: string; body: string | null };
  path: string | null;
  locale: readonly (string | null | undefined)[];
  scope: { organizationId: string; place?: string };
  sender?: { id?: string; address?: string; name?: string };
};
/** `notified`: the people who got it in the app (a live bell refreshes for them). */
export type NotifyResult = {
  recipients: number;
  written: number;
  emailed: number;
  notified: string[];
};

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
    /** `place`: the note is about something inside that place (the app may style by it). */
    scope?: { organizationId: string; place?: string };
    /** Who it is from, when the note names a sender (else the app's own address). */
    sender?: { id?: string; address?: string; name?: string };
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
const placesKey = 'inbox.places';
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
const view = (
  row: Row,
  facts: {
    icon(topic: string): NotificationView['icon'];
    place(id: string): NotificationPlace | null;
    link(place: string, link: string): string;
  },
): NotificationView => {
  const place = row.place ? facts.place(row.place) : null;
  const link = safeNotificationLink(row.link);
  return {
    id: row.id,
    topic: row.topic,
    tone: (notificationTones as readonly string[]).includes(row.tone)
      ? (row.tone as NotificationView['tone'])
      : 'neutral',
    icon: facts.icon(row.topic),
    title: read(row.title) ?? { text: '' },
    body: read(row.body),
    link: link && place ? safeNotificationLink(facts.link(place.id, link)) : link,
    actor: row.actorId ? { id: row.actorId, name: row.actorName ?? '' } : null,
    place,
    count: row.count,
    read: !!row.readAt,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
};
const sameTrigger = (a: NotificationTrigger, b: NotificationTrigger) =>
  'operation' in a
    ? 'operation' in b && a.operation === b.operation
    : 'event' in a
      ? 'event' in b && a.event === b.event
      : 'service' in b && a.service === b.service && a.method === b.method;

/** The AI assistant's tool list (@bitakit/ai-assistant), when it is installed (an optional neighbour). */
const assistantTools = serviceKey<{ offer(ids: readonly string[]): () => void }>(
  'ai-assistant.tools',
);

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
  type Audience = (scope: { organizationId: string; place?: string }) => Promise<string[]>;
  const audiences = new Map<string, Audience>();
  let places: InboxPlaces | undefined;
  const listeners = new Set<(organizationId: string, recipients: readonly string[]) => void>();
  let sendEmail: ((email: NoteEmail) => Promise<boolean>) | undefined;
  let peopleOf:
    | ((organizationId: string, ids: readonly string[]) => Promise<Map<string, PersonForEmail>>)
    | undefined;

  const placeOf = (note: NotificationNote) => (places && note.place ? note.place : '');
  const recipientsOf = async (note: NotificationNote): Promise<string[]> => {
    const place = placeOf(note);
    let ids: readonly string[];
    if (typeof note.recipients === 'string') {
      const audience = audiences.get(note.recipients);
      if (!audience) throw new Error(`No audience "${note.recipients}" is known to the inbox.`);
      ids = await audience({ organizationId: note.organizationId, ...(place ? { place } : {}) });
    } else ids = note.recipients;
    // Something inside a place reaches only people who may open it now, however they were named:
    // a stored choice never sends the names inside a place someone lost access to.
    if (place && places) {
      const members = new Set(await places.members({ organizationId: note.organizationId, place }));
      ids = ids.filter((id) => members.has(id));
    }
    return [...new Set(ids)].filter((id) => id && id !== note.skip).slice(0, 1000);
  };
  const choicesOf = async (ids: readonly string[]) => {
    const store = optional(() => getService(services, settingsStore));
    const found = store ? await store.values('user', ids, [choicesKey, placesKey]) : new Map();
    return (id: string) => ({
      topics: found.get(id)?.[choicesKey] as NotificationChoices | undefined,
      places: found.get(id)?.[placesKey] as NotificationPlaceChoices | undefined,
    });
  };
  /** The places the reader may open now (null while the app names no places). */
  const openFor = async (ctx: RequestContext): Promise<NotificationPlace[] | null> =>
    places && ctx.organization && ctx.user
      ? places.open({ organizationId: ctx.organization.id, personId: ctx.user.id, ctx })
      : null;
  // A note about a place shows only while the app says the reader may open it: with no places
  // named (yet, or any more), none of them.
  const visible = (open: NotificationPlace[] | null): Where =>
    open
      ? { OR: [{ place: '' }, { place: { in: open.map((place) => place.id) } }] }
      : { place: '' };

  /** One topic's notes for one fact; a topic that fails is logged, never thrown. */
  const runTopic = async (
    id: string,
    definition: NotificationTopicDefinition,
    fact: NotificationFact,
  ): Promise<void> => {
    try {
      const built = await definition.build(fact, { services });
      const notes: readonly NotificationNote[] = !built
        ? []
        : Array.isArray(built)
          ? built
          : [built as NotificationNote];
      for (const note of notes) await service.notify({ tone: definition.tone, ...note, topic: id });
    } catch (error) {
      console.error(`[bitakit] Notification topic "${id}" failed.`, error);
    }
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
              // This topic only: every topic of the event has a listener of its own.
              void runTopic(id, definition, { event, data: fired?.data });
            }) as never,
          ),
        );
      return () => {
        topics.delete(id);
        for (const stop of stops) stop();
      };
    },
    /**
     * The topics, as the settings pages show them: groups by their lowest `sectionOrder`, topics
     * by `order` inside. A group's title, sentence and page come from its first topic with them.
     */
    topics(): NotificationTopicView[] {
      const all = [...topics.entries()].map(([id, { plugin, definition }]) => ({
        id,
        plugin,
        definition,
        section: definition.section ?? plugin,
      }));
      const first = (
        section: string,
        key: 'sectionLabel' | 'sectionDescription' | 'sectionHref',
      ): string =>
        all.find((topic) => topic.section === section && topic.definition[key])?.definition[key] ??
        '';
      const placeOfSection = (section: string) =>
        Math.min(
          ...all
            .filter((topic) => topic.section === section)
            .map((topic) => topic.definition.sectionOrder ?? 1000),
        );
      return all
        .sort(
          (a, b) =>
            placeOfSection(a.section) - placeOfSection(b.section) ||
            a.section.localeCompare(b.section) ||
            (a.definition.order ?? 100) - (b.definition.order ?? 100) ||
            a.definition.label.localeCompare(b.definition.label),
        )
        .map(({ id, plugin, definition, section }) => ({
          id,
          plugin,
          level: definition.level ?? 'organization',
          section,
          sectionLabel: first(section, 'sectionLabel') || section,
          sectionDescription: first(section, 'sectionDescription'),
          sectionHref: first(section, 'sectionHref'),
          label: definition.label,
          description: definition.description ?? '',
          defaults: [...definition.defaults],
        }));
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
      for (const [id, { definition }] of topics)
        if (triggersOf(definition).some((on) => sameTrigger(on, trigger)))
          await runTopic(id, definition, fact);
    },
    /**
     * Tells people. With `topic`, each person gets it where they chose (default: the topic's
     * own); without, in the app. Trusted: `recipients` must come from verified membership.
     */
    async notify(note: NotificationNote & { topic?: string }): Promise<NotifyResult> {
      const topic = note.topic ? topics.get(note.topic) : undefined;
      const place = placeOf(note);
      const recipients = await recipientsOf(note);
      const result: NotifyResult = {
        recipients: recipients.length,
        written: 0,
        emailed: 0,
        notified: [],
      };
      if (!recipients.length) return result;
      const choice = topic ? await choicesOf(recipients) : undefined;
      const allowed = note.channels ?? (topic ? ['app', 'email'] : ['app']);
      const wants = (id: string, channel: NotificationChannel) =>
        allowed.includes(channel) &&
        (!topic ||
          channelsFor(
            choice?.(id).topics,
            { id: note.topic!, defaults: topic.definition.defaults, level: topic.definition.level },
            { id: place, choices: choice?.(id).places },
          ).includes(channel));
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
            data: {
              title,
              body,
              link,
              tone,
              count: open.count + 1,
              actorId: note.actor?.id ?? null,
              actorName: note.actor?.name ?? null,
            },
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
              place,
            },
          });
        result.written += 1;
        result.notified.push(recipientId);
      }
      if (result.notified.length)
        for (const listener of listeners) {
          try {
            listener(note.organizationId, result.notified);
          } catch (error) {
            console.error('[bitakit] An inbox listener failed.', error);
          }
        }
      const byEmail = recipients.filter((id) => wants(id, 'email'));
      const emails =
        byEmail.length && !sendEmail
          ? optional(() => getService(services, systemEmails))
          : undefined;
      if ((sendEmail || emails) && peopleOf && byEmail.length) {
        const people = await peopleOf(note.organizationId, byEmail);
        // Like the bell: a note about a place opens inside it.
        const path =
          link && place ? safeNotificationLink(places?.link?.(place, link) ?? link) : link;
        const address = emails?.address;
        const absolute =
          path && address ? optional(() => new URL(path, address).toString()) : undefined;
        const values = {
          title: filledNotificationText(notificationText(note.title)),
          body: note.body ? filledNotificationText(notificationText(note.body)) : null,
        };
        const scope = {
          organizationId: note.organizationId,
          // A place topic's email looks like the place (when the app styles places).
          ...(place && topic?.definition.level === 'place' ? { place } : {}),
        };
        for (const id of byEmail) {
          const person = people.get(id);
          if (!person?.email) continue;
          const sender = note.sender ? { sender: note.sender } : {};
          try {
            const sent = sendEmail
              ? await sendEmail({
                  id: 'inbox.notification',
                  to: person.email,
                  values,
                  path: path || null,
                  locale: [person.locale],
                  scope,
                  ...sender,
                })
              : await emails!.send({
                  id: 'inbox.notification',
                  to: person.email,
                  values: { ...values, link: absolute ?? null },
                  locale: [person.locale],
                  scope,
                  ...sender,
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
    /**
     * Names a group of people a note may go to, such as `organization-managers`. For a note about a
     * place the scope names it (`place-members` of a workspace).
     */
    audience(name: string, members: Audience) {
      audiences.set(name, members);
      return () => {
        if (audiences.get(name) === members) audiences.delete(name);
      };
    },
    /** Names the app's places (KnightCMS: its workspaces). One at a time; returns its removal. */
    addPlaces(source: InboxPlaces) {
      places = source;
      return () => {
        if (places === source) places = undefined;
      };
    },
    /** Hears who got new notes in the app (a live bell); returns its removal. */
    onNotified(listener: (organizationId: string, recipients: readonly string[]) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Says how the inbox finds people's addresses; without it nothing goes out by email. */
    people(find: NonNullable<typeof peopleOf>) {
      peopleOf = find;
    },
    /**
     * Says how the inbox sends its email when the app sends mail its own way (KnightCMS: styled
     * per workspace). Default: the app's system emails (`@bitakit/email`).
     */
    emails(send: NonNullable<typeof sendEmail>) {
      sendEmail = send;
      return () => {
        if (sendEmail === send) sendEmail = undefined;
      };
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
      const open = await openFor(ctx);
      const shown = visible(open);
      const where: Where = input.filter === 'unread' ? { ...shown, readAt: null } : shown;
      const [items, total, unread] = await Promise.all([
        rows.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        rows.count({ where }),
        rows.count({ where: { ...shown, readAt: null } }),
      ]);
      const byId = new Map((open ?? []).map((place) => [place.id, place]));
      const facts = {
        icon: (id: string) => topics.get(id)?.definition.icon ?? null,
        place: (id: string) => byId.get(id) ?? null,
        link: (place: string, link: string) => places?.link?.(place, link) ?? link,
      };
      return { items: items.map((row) => view(row, facts)), total, unread, page, pageSize };
    },
    /** How many notes the reader has not read (in places they may still open). */
    async unread(ctx: RequestContext): Promise<number> {
      if (!ctx.user || !ctx.organization) return 0;
      const shown = visible(await openFor(ctx));
      return rowsOf(data().as(ctx)).count({ where: { ...shown, readAt: null } });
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
