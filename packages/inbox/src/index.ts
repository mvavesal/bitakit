import {
  expandContributions,
  serviceKey,
  type DiscoveredFile,
  type RequestContext,
} from '@bitakit/core';
import type { Inbox } from './server/services/notes.js';

export type { Inbox, NoteEmail, NotifyResult, PersonForEmail } from './server/services/notes.js';
/** The inbox: `getService(services, inbox).notify({ organizationId, recipients, title })`. */
export const inbox = serviceKey<Inbox>('inbox.notes');

/** Where a person gets a note: in the app (the bell), by email, both or neither. */
export type NotificationChannel = 'app' | 'email';
export const notificationChannels: readonly NotificationChannel[] = ['app', 'email'];
export type NotificationTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
export const notificationTones: readonly NotificationTone[] = [
  'neutral',
  'info',
  'success',
  'warning',
  'error',
];

/**
 * A text of a note. `text` is English with `{name}` places for `values`; `key` is the same text
 * in the app's translations, when it has one, so each reader sees their own language.
 */
export type NotificationText = {
  text: string;
  key?: string;
  values?: Record<string, string | number>;
};

/** When a topic fires. */
export type NotificationTrigger =
  /** After a server operation succeeded, e.g. `notes.share`. */
  | { operation: string }
  /** On an event, e.g. `billing.payment-failed`. */
  | { event: string }
  /** After a call of a service, handed in by a host that watches its own services. */
  | { service: string; method: string };

/** What fired: the operation's input, result and request, the event's data, or the call. */
export type NotificationFact = {
  operation?: string;
  input?: unknown;
  result?: unknown;
  ctx?: RequestContext;
  event?: string;
  data?: unknown;
  service?: string;
  method?: string;
  args?: readonly unknown[];
};

/** One note a topic (or any server code) asks for. */
export type NotificationNote = {
  organizationId: string;
  /** User ids, or the name of an audience the app knows (such as `organization-managers`). */
  recipients: readonly string[] | string;
  /** Never tell this person: usually the one who acted. */
  skip?: string | null;
  title: NotificationText | string;
  body?: NotificationText | string | null;
  /** A path inside the app (`/settings/…`); anything else is dropped. */
  link?: string | null;
  tone?: NotificationTone;
  /** Who caused it. */
  actor?: { id: string; name?: string } | null;
  /** Folds repeats: an unread note of the same person and key counts up instead of a new row. */
  groupKey?: string | null;
  /** Only these channels for this note, still within each person's own choice. */
  channels?: readonly NotificationChannel[];
  /**
   * Where in the app it happened, in an app with places (`addPlaces`: KnightCMS's workspaces). It
   * reaches only people who may open that place now, they choose its topics per place, and the
   * bell shows it only while they still may.
   */
  place?: string | null;
  /** The email copy's sender, as the app's system emails know it: a saved sender or an address. */
  sender?: { id?: string; address?: string; name?: string } | null;
};

/** `organization`: about the organization itself; `place`: something inside one place. */
export type NotificationTopicLevel = 'organization' | 'place';
export const notificationTopicLevels: readonly NotificationTopicLevel[] = ['organization', 'place'];

/**
 * The icons a note or a group can show, by name; anything else shows the tone's own icon. Names
 * keep topic files on the server: they hold no component.
 */
export const notificationIcons = [
  'archive',
  'bell',
  'category',
  'check',
  'close',
  'danger',
  'document',
  'gallery',
  'import',
  'key',
  'link',
  'link-circle',
  'mail',
  'refresh',
  'routing',
  'settings',
  'shield',
  'user',
  'user-add',
  'user-edit',
  'user-tick',
] as const;
export type NotificationIcon = (typeof notificationIcons)[number];

export type NotificationTopicDefinition = {
  kind: 'notification-topic';
  /** English; the app may translate them (`inbox.topics.<id>.label` / `.description`). */
  label: string;
  description?: string;
  /** Default `organization`. A `place` topic is chosen on each place's own page. */
  level?: NotificationTopicLevel;
  /** The group on the settings page (default: the plugin). */
  section?: string;
  /** The group's title and one sentence about it; the first topic of a group that has them wins. */
  sectionLabel?: string;
  sectionDescription?: string;
  /** The page the group is about: the settings page shows that page's menu icon. */
  sectionHref?: string;
  /** Lower first: groups by their lowest topic, topics inside a group. */
  sectionOrder?: number;
  order?: number;
  /** Where people get it until they choose; `[]` = off. */
  defaults: readonly NotificationChannel[];
  tone?: NotificationTone;
  /** The note's icon in the bell; without it the tone's. */
  icon?: NotificationIcon;
  on: NotificationTrigger | readonly NotificationTrigger[];
  /** The note(s) for this fact, or null when it is not worth telling. */
  build(
    fact: NotificationFact,
    tools: { services: object },
  ):
    | NotificationNote
    | readonly NotificationNote[]
    | null
    | Promise<NotificationNote | readonly NotificationNote[] | null>;
};

/**
 * A topic people can be told about: `<plugin>/server/contributions/notification-topics/<name>.ts`.
 * Its id is `<plugin>.<name>`. The plugin a note is about declares it, so removing the plugin
 * removes its topics. A topic says when it fires and what it says; who gets it where is each
 * person's own choice.
 */
export function defineNotificationTopic(
  topic: Omit<NotificationTopicDefinition, 'kind'>,
): NotificationTopicDefinition {
  if (topic.defaults.some((channel) => !notificationChannels.includes(channel)))
    throw new Error(`Notification topic "${topic.label}": defaults are 'app' and/or 'email'.`);
  if (topic.level && !notificationTopicLevels.includes(topic.level))
    throw new Error(`Notification topic "${topic.label}": level is 'organization' or 'place'.`);
  return { ...topic, kind: 'notification-topic' };
}
export const triggersOf = (
  topic: Pick<NotificationTopicDefinition, 'on'>,
): readonly NotificationTrigger[] =>
  Array.isArray(topic.on) ? topic.on : [topic.on as NotificationTrigger];

export type DiscoveredNotificationTopic = { id: string; definition: NotificationTopicDefinition };
const isTopic = (value: unknown) =>
  !!value && typeof value === 'object' && 'kind' in value && value.kind === 'notification-topic';
export function discoverNotificationTopics(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredNotificationTopic[] {
  return expandContributions(files, isTopic).map(({ value, path }) => ({
    id: [module, ...path].filter(Boolean).join('.'),
    definition: value as NotificationTopicDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'notification-topics': DiscoveredNotificationTopic;
  }
}

/** A topic as the settings page shows it, in the order the page shows it. */
export type NotificationTopicView = {
  id: string;
  plugin: string;
  level: NotificationTopicLevel;
  section: string;
  sectionLabel: string;
  sectionDescription: string;
  sectionHref: string;
  label: string;
  description: string;
  defaults: NotificationChannel[];
};
/** A place as a note shows it. */
export type NotificationPlace = { id: string; name: string };
/** One note as its reader sees it. `count` > 1 = folded repeats. */
export type NotificationView = {
  id: string;
  topic: string;
  tone: NotificationTone;
  icon: NotificationIcon | null;
  title: NotificationText;
  body: NotificationText | null;
  /** Opens what it is about (inside its place when it has one). */
  link: string;
  /** Someone who left keeps the id and an empty name. */
  actor: { id: string; name: string; image?: string | null } | null;
  place: NotificationPlace | null;
  count: number;
  read: boolean;
  createdAt: string;
  updatedAt: string;
};

/**
 * The places of an app (`inbox.addPlaces`): KnightCMS's workspaces, a project. Everything is
 * asked on the server, from verified membership.
 */
export type InboxPlaces = {
  /** In a sentence: 'workspace'. */
  noun: string;
  /**
   * The places this person may open now: the bell shows notes of those only. `ctx` is the reader's
   * request, with what the app verified about them.
   */
  open(scope: {
    organizationId: string;
    personId: string;
    ctx: RequestContext;
  }): Promise<NotificationPlace[]>;
  /** Everyone who may open a place now: a note about it reaches only them. */
  members(scope: { organizationId: string; place: string }): Promise<string[]>;
  /** The path that opens `link` inside the place (switching to it first); default the link. */
  link?(place: string, link: string): string;
};
export type NotificationPage = {
  items: NotificationView[];
  total: number;
  unread: number;
  page: number;
  pageSize: number;
};
/** A person's choices: topic id → channels. A topic that is absent keeps its own default. */
export type NotificationChoices = Record<string, NotificationChannel[]>;
/** A person's choice for one place: `off` = nothing from it; `topics` = its own switches. */
export type NotificationPlaceChoice = { off?: boolean; topics?: NotificationChoices };
/** Place id → that place's choice. Nothing is inherited between places or from the organization. */
export type NotificationPlaceChoices = Record<string, NotificationPlaceChoice>;

export const notificationLimits = {
  pageSize: 50,
  text: 1000,
  link: 500,
  retentionDays: 90,
} as const;

/** A path inside the app a note may open; '' for anything else (another site, a scheme). */
export function safeNotificationLink(link: string | null | undefined): string {
  if (!link || link.length > notificationLimits.link) return '';
  return /^\/[A-Za-z0-9\-._~%/]*(\?[A-Za-z0-9\-._~%&=]*)?$/.test(link) && !link.includes('//')
    ? link
    : '';
}
/** A text as stored: a plain string is its own English text. */
export const notificationText = (value: NotificationText | string): NotificationText =>
  typeof value === 'string' ? { text: value } : value;
/** The English text with its values filled in (emails, and readers without a translation). */
export const filledNotificationText = (value: NotificationText): string =>
  value.text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    value.values && name in value.values ? String(value.values[name]) : whole,
  );
const asRecord = <T>(value: unknown): Record<string, T> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, T>) : {};
/** Whether a place sends this person anything at all. */
export const placeOn = (choice: NotificationPlaceChoice | undefined): boolean => !choice?.off;
/**
 * Where a person gets a topic: their own choice, else the topic's default. A `place` topic about
 * a place reads that place's own choice (nothing while the place is off). Stored values are
 * checked, never trusted.
 */
export const channelsFor = (
  choices: NotificationChoices | undefined,
  topic: {
    id: string;
    defaults: readonly NotificationChannel[];
    level?: NotificationTopicLevel;
  },
  place?: { id?: string | null; choices?: NotificationPlaceChoices },
): NotificationChannel[] => {
  let chosen: unknown = asRecord<unknown>(choices)[topic.id];
  if (topic.level === 'place' && place?.id) {
    const choice = asRecord<NotificationPlaceChoice>(place.choices)[place.id];
    if (!placeOn(choice)) return [];
    chosen = asRecord<unknown>(choice?.topics)[topic.id];
  }
  return (Array.isArray(chosen) ? (chosen as unknown[]) : [...topic.defaults]).filter(
    (channel): channel is NotificationChannel =>
      notificationChannels.includes(channel as NotificationChannel),
  );
};
