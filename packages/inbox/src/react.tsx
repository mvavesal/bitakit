'use client';
import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { useNavigation, useService, useSetting, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Empty,
  EmptyHeader,
  EmptyTitle,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  PageHeader,
  Skeleton,
  Switch,
  cardSurface,
} from '@bitakit/ui/components';
import BellIcon from 'reicon-react/icons/Bell';
import SearchIcon from 'reicon-react/icons/SearchNormal';
import {
  channelsFor,
  filledNotificationText,
  notificationChannels,
  placeOn,
  type NotificationChannel,
  type NotificationChoices,
  type NotificationPlaceChoice,
  type NotificationPlaceChoices,
  type NotificationText,
  type NotificationTopicLevel,
  type NotificationTopicView,
} from './index.js';
import type { InboxReader } from './services/reader.js';

// The inbox's screen parts: the choices of a person (one card per group of topics, each topic a
// row with In app and Email) for the organization's settings page and for each place's own page,
// and the words of a note in the reader's language. Texts come from the app's translations where
// it has them (`inbox.*`; a topic's `inbox.topics.<id>.label|description`, a group's
// `inbox.sections.<section>` and `inbox.sectionTexts.<section>`), else the plugin's English words.

type Handle<T> = { value: T; set(value: T): Promise<unknown>; disabled: boolean };
type Icon = ComponentType<{ className?: string }>;
type Toasts = { show(message: string, options?: { description?: string }): void };

/** The bell reads its count again on this event (besides every minute and when the tab comes back). */
export const inboxEvent = 'bitakit:inbox';
/** Tells the bell to look again now: call it where the app hears of a new note live (a realtime push). */
export const checkInbox = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(inboxEvent));
};

/** Shows a short message on the screen (the Shell's toasts), when the app has them. */
export const useToasts = () => useService('notifications' as never) as Toasts | undefined;

/** A note's text in the reader's language: a value written `@key` is itself a translated text. */
export function useNoteText() {
  const t = useTranslation();
  return useCallback(
    (value: NotificationText | null | undefined): string => {
      if (!value) return '';
      if (!value.key || !t.has(value.key)) return filledNotificationText(value);
      const values = Object.fromEntries(
        Object.entries(value.values ?? {}).map(([name, item]) => [
          name,
          typeof item === 'string' && item.startsWith('@') ? t(item.slice(1)) : item,
        ]),
      );
      return t(value.key, values, filledNotificationText(value));
    },
    [t],
  );
}

/** The person's choices (kept on the server): organization topics and each place's own. */
export function useNotificationChoices() {
  const topics = useSetting('inbox.topics') as unknown as Handle<NotificationChoices>;
  const places = useSetting('inbox.places') as unknown as Handle<NotificationPlaceChoices>;
  return { topics, places };
}

/** The topics of the installed plugins (a plugin that is off brings none). */
export function useNotificationTopics() {
  const reader = useService('inbox.reader' as never) as InboxReader | undefined;
  const [state, setState] = useState<{ topics: NotificationTopicView[] | null; failed: boolean }>({
    topics: null,
    failed: false,
  });
  useEffect(() => {
    if (!reader) return;
    let live = true;
    reader
      .topics()
      .then((found) => live && setState({ topics: found.topics, failed: false }))
      .catch(() => live && setState({ topics: null, failed: true }));
    return () => {
      live = false;
    };
  }, [reader]);
  return state;
}

/** A topic's label and description, a group's title and sentence, in the reader's language. */
export function useTopicText() {
  const t = useTranslation();
  return useMemo(() => {
    const own = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback);
    return {
      label: (topic: NotificationTopicView) => own(`inbox.topics.${topic.id}.label`, topic.label),
      description: (topic: NotificationTopicView) =>
        own(`inbox.topics.${topic.id}.description`, topic.description),
      section: (topic: NotificationTopicView) =>
        own(`inbox.sections.${topic.section}`, topic.sectionLabel),
      sectionText: (topic: NotificationTopicView) =>
        own(`inbox.sectionTexts.${topic.section}`, topic.sectionDescription),
    };
  }, [t]);
}

/** The menu icon of the page a group is about: the longest menu entry the path lies under. */
function useMenuIcons(slots: readonly string[]) {
  const app = useNavigation('shell.navigation');
  const own = useNavigation(slots[0] ?? 'shell.navigation');
  return useCallback(
    (path: string): Icon | undefined => {
      let best: { length: number; icon: Icon } | undefined;
      for (const item of [...own.items, ...app.items]) {
        const href = item.href?.split(/[?#]/)[0];
        const icon = item.icon as Icon | undefined;
        if (!path || !href || !icon || href === '/') continue;
        const under = path === href || path.startsWith(`${href}/`);
        if (under && (!best || href.length > best.length)) best = { length: href.length, icon };
      }
      return best?.icon;
    },
    [own.items, app.items],
  );
}

function TopicsLoading({ failed }: { failed: boolean }) {
  const t = useTranslation();
  return failed ? (
    <AlertMessage tone="error">
      {t('inbox.settings.topicsFailed', undefined, 'The notification topics could not be loaded.')}
    </AlertMessage>
  ) : (
    <div aria-busy="true" className="flex flex-col gap-3">
      <span role="status" className="sr-only">
        {t('inbox.settings.loading', undefined, 'Loading…')}
      </span>
      <Skeleton className="h-36 w-full rounded-card" />
      <Skeleton className="h-36 w-full rounded-card" />
    </div>
  );
}

function Nothing({ text }: { text: string }) {
  return (
    <Empty className="py-10">
      <EmptyHeader>
        <EmptyTitle>{text}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  );
}

type GroupsProps = {
  topics: readonly NotificationTopicView[];
  level: NotificationTopicLevel;
  query?: string;
  channelsOf(topic: NotificationTopicView): readonly NotificationChannel[];
  /** Several topics at once (a whole group's In app or Email). */
  onChange(changes: { topic: NotificationTopicView; value: NotificationChannel[] }[]): void;
  disabled?: boolean;
  /** Finds a group's icon by the page it is about. */
  iconOf(path: string): Icon | undefined;
};

/** One card per group, stacked; a search without a match says so. */
function TopicGroups({ topics, level, query = '', ...rest }: GroupsProps) {
  const t = useTranslation();
  const text = useTopicText();
  const needle = query.trim().toLowerCase();
  const ofLevel = topics.filter((topic) => topic.level === level);
  const shown = ofLevel.filter(
    (topic) =>
      !needle ||
      [text.label(topic), text.description(topic), text.section(topic)].some((value) =>
        value.toLowerCase().includes(needle),
      ),
  );
  if (!ofLevel.length)
    return (
      <Nothing text={t('inbox.settings.noTopics', undefined, 'Nothing to choose here yet.')} />
    );
  if (!shown.length)
    return <Nothing text={t('inbox.settings.noMatch', undefined, 'No notification matches.')} />;
  const sections = [...new Set(shown.map((topic) => topic.section))];
  return (
    <div className="flex flex-col gap-4">
      {sections.map((section) => (
        <TopicGroup
          key={section}
          rows={shown.filter((topic) => topic.section === section)}
          {...rest}
        />
      ))}
    </div>
  );
}

const pick = (current: Set<NotificationChannel>) =>
  notificationChannels.filter((channel) => current.has(channel));

function TopicGroup({
  rows,
  channelsOf,
  onChange,
  disabled,
  iconOf,
}: { rows: NotificationTopicView[] } & Omit<GroupsProps, 'topics' | 'level' | 'query'>) {
  const t = useTranslation();
  const text = useTopicText();
  const first = rows[0]!;
  const GroupIcon = iconOf(first.sectionHref) ?? BellIcon;
  const title = text.section(first);
  const sentence = text.sectionText(first);
  const on = rows.filter((topic) => channelsOf(topic).length > 0).length;
  const all = (channel: NotificationChannel) =>
    rows.every((topic) => channelsOf(topic).includes(channel));
  const change = (topics: NotificationTopicView[], channel: NotificationChannel, value: boolean) =>
    onChange(
      topics.map((topic) => {
        const current = new Set(channelsOf(topic));
        if (value) current.add(channel);
        else current.delete(channel);
        return { topic, value: pick(current) };
      }),
    );
  const channelName = (channel: NotificationChannel) =>
    channel === 'app'
      ? t('inbox.settings.inApp', undefined, 'In app')
      : t('inbox.settings.email', undefined, 'Email');
  return (
    <section className={`${cardSurface} overflow-hidden`} aria-label={title}>
      <header className="flex items-start gap-3 border-b px-4 py-3">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground [&_svg]:size-4"
        >
          <GroupIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="text-sm font-semibold">{title}</h3>
          {sentence ? <p className="text-xs text-muted-foreground">{sentence}</p> : null}
          <p className="text-xs text-muted-foreground">
            {t('inbox.settings.onCount', { on, total: rows.length }, `${on} of ${rows.length} on`)}
          </p>
        </div>
        {notificationChannels.map((channel) => (
          <label
            key={channel}
            className="flex w-16 shrink-0 flex-col items-center gap-1 text-xs text-muted-foreground"
          >
            <span>{channelName(channel)}</span>
            <Switch
              size="sm"
              checked={all(channel)}
              disabled={disabled}
              onCheckedChange={(value) => change(rows, channel, value)}
              aria-label={t(
                'inbox.settings.allLabel',
                { channel: channelName(channel), area: title },
                `${channelName(channel)} for all of ${title}`,
              )}
            />
          </label>
        ))}
      </header>
      <ul>
        {rows.map((topic) => {
          const name = text.label(topic);
          const hint = text.description(topic);
          const current = channelsOf(topic);
          return (
            <li
              key={topic.id}
              className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm">{name}</span>
                {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
              </span>
              {notificationChannels.map((channel) => (
                <span key={channel} className="flex w-16 shrink-0 justify-center">
                  <Switch
                    size="sm"
                    checked={current.includes(channel)}
                    disabled={disabled}
                    onCheckedChange={(value) => change([topic], channel, value)}
                    aria-label={t(
                      'inbox.settings.channelLabel',
                      { channel: channelName(channel), topic: name },
                      `${channelName(channel)}: ${name}`,
                    )}
                  />
                </span>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Settings › Notifications: what is about the organization itself. Places choose their own. */
export function OrganizationNotifications() {
  const t = useTranslation();
  const toasts = useToasts();
  const { topics: loaded, failed } = useNotificationTopics();
  const { topics: choices } = useNotificationChoices();
  const iconOf = useMenuIcons([]);
  const save = (changes: { topic: { id: string }; value: NotificationChannel[] }[]) => {
    const next = { ...(choices.value ?? {}) };
    for (const change of changes) next[change.topic.id] = change.value;
    void choices
      .set(next)
      .catch(() =>
        toasts?.show(t('inbox.settings.saveFailed', undefined, 'Your choice was not saved.')),
      );
  };
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        {t(
          'inbox.settings.organizationText',
          undefined,
          'What you hear about the organization itself, in the app and by email.',
        )}
      </p>
      {!loaded ? (
        <TopicsLoading failed={failed} />
      ) : (
        <TopicGroups
          topics={loaded}
          level="organization"
          channelsOf={(topic) => channelsFor(choices.value, topic)}
          onChange={save}
          disabled={choices.disabled}
          iconOf={iconOf}
        />
      )}
    </div>
  );
}

/**
 * A place's own Notifications page: what this person hears about from inside one place (a
 * workspace), one card per group, and one switch for the whole place. Nothing comes from or goes
 * to the organization page. `navigation` names the place's own menu (its icons mark the groups).
 */
export function PlaceNotifications({
  place,
  title,
  subtitle,
  navigation,
}: {
  place: string;
  title?: string;
  subtitle?: string;
  navigation?: string;
}) {
  const t = useTranslation();
  const toasts = useToasts();
  const { topics: loaded, failed } = useNotificationTopics();
  const { places } = useNotificationChoices();
  const iconOf = useMenuIcons(navigation ? [navigation] : []);
  const [query, setQuery] = useState('');
  const all = places.value ?? {};
  const choice = all[place] as NotificationPlaceChoice | undefined;
  const on = placeOn(choice);
  const store = (next: NotificationPlaceChoice) =>
    void places
      .set({ ...all, [place]: next })
      .catch(() =>
        toasts?.show(t('inbox.settings.saveFailed', undefined, 'Your choice was not saved.')),
      );
  const channelsOf = (topic: NotificationTopicView) =>
    channelsFor(undefined, topic, { id: place, choices: { [place]: { ...choice, off: false } } });
  const change = (changes: { topic: { id: string }; value: NotificationChannel[] }[]) => {
    const topics = { ...(choice?.topics ?? {}) };
    for (const item of changes) topics[item.topic.id] = item.value;
    store({ ...choice, off: !on, topics });
  };
  const switchLabel = t('inbox.place.switch', undefined, 'Get notifications from here');
  return (
    <div className="flex w-full min-w-0 flex-col gap-6 pb-12">
      <PageHeader
        title={title ?? t('inbox.place.title', undefined, 'Notifications')}
        subtitle={
          subtitle ??
          t(
            'inbox.place.subtitle',
            undefined,
            'What you hear about from here, in the app and by email.',
          )
        }
      />
      <div className="flex max-w-3xl flex-col gap-4">
        <label className={`${cardSurface} flex items-center gap-4 px-4 py-3`}>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{switchLabel}</span>
            <span className="text-xs text-muted-foreground">
              {t(
                'inbox.place.switchText',
                undefined,
                'Off: nothing from here, in the app or by email.',
              )}
            </span>
          </span>
          <Switch
            checked={on}
            disabled={places.disabled}
            onCheckedChange={(value) => store({ ...choice, off: !value })}
            aria-label={switchLabel}
          />
        </label>
        {!on ? null : !loaded ? (
          <TopicsLoading failed={failed} />
        ) : (
          <>
            <InputGroup className="sm:w-80">
              <InputGroupAddon>
                <SearchIcon aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={t('inbox.settings.search', undefined, 'Search notifications')}
                placeholder={t('inbox.settings.searchPlaceholder', undefined, 'Search…')}
              />
            </InputGroup>
            <TopicGroups
              topics={loaded}
              level="place"
              query={query}
              channelsOf={channelsOf}
              onChange={change}
              disabled={places.disabled}
              iconOf={iconOf}
            />
          </>
        )}
      </div>
    </div>
  );
}
