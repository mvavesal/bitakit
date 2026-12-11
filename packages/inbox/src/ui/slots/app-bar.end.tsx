'use client';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useAuth, useService, useTranslation } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  Empty,
  EmptyHeader,
  EmptyTitle,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Segmented,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@bitakit/ui/components';
import ArchiveIcon from 'reicon-react/icons/Archive';
import BellIcon from 'reicon-react/icons/Bell';
import CategoryIcon from 'reicon-react/icons/Category';
import CheckReadIcon from 'reicon-react/icons/CheckRead';
import CloseCircleIcon from 'reicon-react/icons/CloseCircle';
import DangerIcon from 'reicon-react/icons/Danger';
import DocumentTextIcon from 'reicon-react/icons/DocumentText';
import GalleryIcon from 'reicon-react/icons/Gallery';
import ImportIcon from 'reicon-react/icons/Import';
import InfoCircleIcon from 'reicon-react/icons/InfoCircle';
import KeySquareIcon from 'reicon-react/icons/KeySquare';
import LinkIcon from 'reicon-react/icons/Link';
import LinkCircleIcon from 'reicon-react/icons/LinkCircle';
import RefreshIcon from 'reicon-react/icons/Refresh';
import RoutingIcon from 'reicon-react/icons/Routing';
import Setting2Icon from 'reicon-react/icons/Setting2';
import ShieldTickIcon from 'reicon-react/icons/ShieldTick';
import SmsIcon from 'reicon-react/icons/Sms';
import TickCircleIcon from 'reicon-react/icons/TickCircle';
import UserIcon from 'reicon-react/icons/User';
import UserAddIcon from 'reicon-react/icons/UserAdd';
import UserEditIcon from 'reicon-react/icons/UserEdit';
import UserTickIcon from 'reicon-react/icons/UserTick';
import type {
  NotificationIcon,
  NotificationPage,
  NotificationTone,
  NotificationView,
} from '../../index.js';
import { inboxEvent, useNoteText, useToasts } from '../../react.js';
import type { InboxReader } from '../../services/reader.js';

// The bell, beside the app bar's other tools, for people inside an organization. The number of
// unread notes is read every minute and when the window comes back (and at once when the app
// says so: a `bitakit:inbox` event on window); a new one also shows a short toast. Opening it
// lists the inbox (Unread / All) grouped by day; a note opens what it is about and counts as
// read. Every read goes through the reader's own inbox, which re-checks places on each read.
export const order = 10;

type Icon = ComponentType<{ className?: string }>;
const icons: Record<NotificationIcon, Icon> = {
  archive: ArchiveIcon,
  bell: BellIcon,
  category: CategoryIcon,
  check: TickCircleIcon,
  close: CloseCircleIcon,
  danger: DangerIcon,
  document: DocumentTextIcon,
  gallery: GalleryIcon,
  import: ImportIcon,
  key: KeySquareIcon,
  link: LinkIcon,
  'link-circle': LinkCircleIcon,
  mail: SmsIcon,
  refresh: RefreshIcon,
  routing: RoutingIcon,
  settings: Setting2Icon,
  shield: ShieldTickIcon,
  user: UserIcon,
  'user-add': UserAddIcon,
  'user-edit': UserEditIcon,
  'user-tick': UserTickIcon,
};
const toneIcons: Record<NotificationTone, Icon> = {
  neutral: BellIcon,
  info: InfoCircleIcon,
  success: TickCircleIcon,
  warning: DangerIcon,
  error: CloseCircleIcon,
};
const tones: Record<NotificationTone, string> = {
  neutral: 'bg-muted text-foreground/70',
  info: 'bg-primary/10 text-primary ring-1 ring-primary/20',
  success: 'bg-alert-success-surface text-alert-success ring-1 ring-alert-success-border',
  warning: 'bg-alert-warning-surface text-alert-warning ring-1 ring-alert-warning-border',
  error: 'bg-alert-error-surface text-alert-error ring-1 ring-alert-error-border',
};
const pollMs = 60_000;

const locale = () =>
  typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined;
const dayOf = (iso: string) => {
  const start = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(new Date(iso))) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : 'earlier';
};
const ago = (iso: string) => {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  for (const [unit, size] of [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ] as const)
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  return format.format(0, 'minute');
};
const fullDate = (iso: string) =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export default function NotificationBell() {
  const auth = useAuth();
  const reader = useService('inbox.reader' as never) as InboxReader | undefined;
  if (!auth.user || !auth.organizationId || !reader) return null;
  return <Bell reader={reader} />;
}

function Bell({ reader }: { reader: InboxReader }) {
  const t = useTranslation();
  const say = useNoteText();
  const toasts = useToasts();
  const [unread, setUnread] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'unread' | 'all'>('unread');
  const [page, setPage] = useState<NotificationPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const check = useCallback(async () => {
    const result = await reader.unread().catch(() => null);
    if (!result) return;
    // More than last time (not the first look): the newest as a toast.
    if (last.current !== null && result.unread > last.current) {
      const newest = await reader.list({ filter: 'unread', pageSize: 1 }).catch(() => null);
      const item = newest?.items[0];
      if (item) toasts?.show(say(item.title), { description: say(item.body) || undefined });
    }
    last.current = result.unread;
    setUnread(result.unread);
  }, [reader, toasts, say]);
  useEffect(() => {
    void check();
    const visible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const live = () => void check();
    const timer = setInterval(visible, pollMs);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    window.addEventListener(inboxEvent, live);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
      window.removeEventListener(inboxEvent, live);
    };
  }, [check]);

  const load = useCallback(
    async (which: 'unread' | 'all') => {
      setLoading(true);
      setFailed(false);
      try {
        const result = await reader.list({ filter: which, pageSize: 30 });
        setPage(result);
        setUnread(result.unread);
        last.current = result.unread;
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [reader],
  );
  useEffect(() => {
    if (open) void load(tab);
  }, [open, tab, load]);

  const markRead = async (input: { all: true } | { ids: string[] }) => {
    if (await reader.read(input).catch(() => null)) await load(tab);
  };
  const groups = (['today', 'yesterday', 'earlier'] as const)
    .map((day) => ({
      day,
      items: (page?.items ?? []).filter((item) => dayOf(item.updatedAt) === day),
    }))
    .filter((group) => group.items.length);
  const count = unread ?? 0;
  const title = t('inbox.title', undefined, 'Notifications');
  const dayName = {
    today: t('inbox.today', undefined, 'Today'),
    yesterday: t('inbox.yesterday', undefined, 'Yesterday'),
    earlier: t('inbox.earlier', undefined, 'Earlier'),
  };
  const markLabel = t('inbox.markRead', undefined, 'Mark as read');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative text-muted-foreground hover:text-foreground data-[state=open]:text-foreground"
              aria-label={
                count ? t('inbox.bellUnread', { count }, `Notifications, ${count} unread`) : title
              }
            >
              <BellIcon aria-hidden="true" />
              {count > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-semibold text-primary-foreground tabular-nums ring-2 ring-background"
                >
                  {count > 9 ? '9+' : count}
                </span>
              )}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{title}</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(26rem,calc(100vw-2rem))] gap-0 overflow-hidden rounded-card p-0 shadow-[var(--theme-shadow-overlay,var(--shadow-lg))]"
      >
        <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          <Segmented<'unread' | 'all'>
            size="xs"
            label={title}
            value={tab}
            onChange={setTab}
            options={[
              {
                value: 'unread',
                label: count
                  ? `${t('inbox.unread', undefined, 'Unread')} · ${count}`
                  : t('inbox.unread', undefined, 'Unread'),
              },
              { value: 'all', label: t('inbox.all', undefined, 'All') },
            ]}
          />
        </header>
        <div className="max-h-[min(30rem,65vh)] overflow-y-auto border-y-(length:--border-width) border-border/70 [scrollbar-width:thin]">
          {failed ? (
            <div className="p-3">
              <AlertMessage tone="error">
                {t('inbox.failed', undefined, 'The notifications could not be loaded.')}
              </AlertMessage>
            </div>
          ) : !page && loading ? (
            <div aria-busy="true" className="flex flex-col gap-1 p-1.5">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex gap-3 px-2.5 py-2.5">
                  <Skeleton className="size-9 shrink-0 rounded-card" />
                  <div className="flex flex-1 flex-col gap-2 pt-0.5">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : !page?.items.length ? (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyTitle>
                  {tab === 'unread'
                    ? t('inbox.empty', undefined, 'You are all caught up.')
                    : t('inbox.emptyAll', undefined, 'No notifications yet.')}
                </EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-col py-1.5">
              {groups.map((group) => (
                <section key={group.day} aria-label={dayName[group.day]} className="flex flex-col">
                  <h3 className="px-4 pt-2 pb-1 text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase">
                    {dayName[group.day]}
                  </h3>
                  <ul className="flex flex-col gap-0.5 px-1.5">
                    {group.items.map((item) => (
                      <Note
                        key={item.id}
                        item={item}
                        text={say}
                        times={(n) => t('inbox.times', { count: n }, `${n} times`)}
                        markLabel={markLabel}
                        onOpen={() => {
                          if (!item.read) void markRead({ ids: [item.id] });
                          setOpen(false);
                        }}
                        onRead={() => void markRead({ ids: [item.id] })}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
        <footer className="flex items-center justify-end px-2 py-1.5">
          <Button
            variant="ghost"
            size="sm"
            disabled={!count}
            onClick={() => void markRead({ all: true })}
            className="text-muted-foreground hover:text-foreground"
          >
            <CheckReadIcon aria-hidden="true" />
            {t('inbox.markAll', undefined, 'Mark all as read')}
          </Button>
        </footer>
      </PopoverContent>
    </Popover>
  );
}

function Note({
  item,
  text,
  times,
  markLabel,
  onOpen,
  onRead,
}: {
  item: NotificationView;
  text: ReturnType<typeof useNoteText>;
  times(count: number): string;
  markLabel: string;
  onOpen(): void;
  onRead(): void;
}) {
  const NoteIcon = (item.icon && icons[item.icon]) || toneIcons[item.tone];
  const weight = item.read ? 'font-medium text-foreground/80' : 'font-semibold';
  return (
    <li
      className={join(
        'group relative flex gap-3 rounded-[calc(var(--radius-card)-0.375rem)] px-2.5 py-2.5 transition-colors hover:bg-muted/60 has-[a:focus-visible]:bg-muted/60',
        !item.read && 'bg-selected/40',
      )}
    >
      <span
        aria-hidden="true"
        className={join(
          'flex size-9 shrink-0 items-center justify-center rounded-card [&_svg]:size-4',
          tones[item.tone],
        )}
      >
        <NoteIcon />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {item.link ? (
          <a
            href={item.link}
            onClick={onOpen}
            className={join(
              'text-sm leading-snug outline-none after:absolute after:inset-0 after:rounded-[inherit] [overflow-wrap:anywhere]',
              weight,
            )}
          >
            {text(item.title)}
          </a>
        ) : (
          <span className={join('text-sm leading-snug [overflow-wrap:anywhere]', weight)}>
            {text(item.title)}
          </span>
        )}
        {item.body && (
          <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {text(item.body)}
          </span>
        )}
        <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          {item.place && (
            <>
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="flex size-4 shrink-0 items-center justify-center rounded-[0.3rem] bg-muted text-[0.5rem] font-semibold text-foreground"
                >
                  {item.place.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="truncate">{item.place.name}</span>
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <time dateTime={item.updatedAt} title={fullDate(item.updatedAt)}>
            {ago(item.updatedAt)}
          </time>
          {item.count > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{times(item.count)}</span>
            </>
          )}
        </span>
      </div>
      {!item.read && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="relative z-10 -me-1 mt-0.5 shrink-0"
              aria-label={markLabel}
              onClick={onRead}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-primary transition-transform group-hover:scale-125"
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{markLabel}</TooltipContent>
        </Tooltip>
      )}
    </li>
  );
}
