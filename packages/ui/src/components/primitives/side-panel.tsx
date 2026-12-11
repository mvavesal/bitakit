'use client';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { usePanelRef } from 'react-resizable-panels';
import { Button } from './button.js';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './sheet.js';
import Maximize from 'reicon-react/icons/Maximize';
import Minimize from 'reicon-react/icons/Minimize';
import Xmark from 'reicon-react/icons/Xmark';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from './resizable.js';
import { ScrollArea } from './scroll-area.js';
import { useTranslation } from '../../hooks/use-translation.js';

const phoneQuery = '(max-width: 767px)';
/** Phone widths (the Shell's own mobile breakpoint); false on the server and in the first client render. */
export function usePhone() {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia(phoneQuery);
      media.addEventListener('change', change);
      return () => media.removeEventListener('change', change);
    },
    () => window.matchMedia(phoneQuery).matches,
    () => false,
  );
}

type ContentProps = Pick<
  ComponentProps<typeof SheetContent>,
  'onOpenAutoFocus' | 'onCloseAutoFocus' | 'onEscapeKeyDown'
>;

/**
 * The one side panel of the app, used instead of pop-up dialogs for forms and details (small confirmations stay dialogs).
 * Fixed head (title, one grey line, full screen toggle, Xmark) and fixed footer (the buttons); only the middle scrolls, with
 * the thin overlay scrollbar of ScrollArea. From md it comes in from the right: its left edge is a shadcn Resizable handle
 * (drag or arrow keys to make it wider), the toggle switches between full screen and the original width, and a click beside
 * it closes it unless `lockOutside` – or a form inside it was changed (then only the Xmark, the footer or Escape close it).
 * On phones it is a bottom sheet (up to 92 % of the height, full screen on toggle).
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  wide,
  fill,
  flush,
  grow,
  full: wanted,
  onFullChange,
  actions,
  lockOutside,
  side = 'right',
  docked = false,
  floating = false,
  fullToggle = true,
  phoneFull = false,
  ...content
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** A wider start (forms with two columns, details with tables). */
  wide?: boolean;
  /** Let a table or other scrollable child fill the available panel body. */
  fill?: boolean;
  /** With `fill`: no padding around the body (a layout of its own, e.g. the assistant's chat and canvas). */
  flush?: boolean;
  /** The scrolling body is at least as tall as the panel, so a child with `flex-1` (a preview) takes the free height; taller
   *  content still scrolls (the email details' preview). */
  grow?: boolean;
  /** Full screen from outside (the assistant opens a result in full screen); the toggle still works and reports it. */
  full?: boolean;
  onFullChange?(full: boolean): void;
  /** Quiet icon buttons in the head, before the full screen toggle (the assistant's history and new chat). */
  actions?: ReactNode;
  /** Clicks beside the panel do not close it (an unsaved step, a secret shown once). Escape and Xmark still ask the owner. */
  lockOutside?: boolean;
  /** Which edge it opens from on larger screens (the assistant opens on the left, where its chat stays in full screen). */
  side?: 'left' | 'right';
  /** Beside the page instead of over it: from md, no
   *  backdrop, the page stays usable and moves aside (theme.css, `--dock-left`), the right edge resizes it; full screen
   *  covers the window. Phones keep the bottom sheet. */
  docked?: boolean;
  /** With `docked`: a pop-up window instead – a card at the bottom right over the page, which neither moves
   *  nor folds its sidebar; full screen still covers the window. */
  floating?: boolean;
  /** The head's full screen toggle (the assistant offers it in its own „…“ menu instead). */
  fullToggle?: boolean;
  /** On phones the whole screen instead of the bottom sheet, the head on top (the assistant's chat, scroll
   *  and prompt were cramped and overlapped in the sheet). */
  phoneFull?: boolean;
} & ContentProps) {
  const phone = usePhone();
  const panel = usePanelRef();
  const [internalFull, setInternalFull] = useState(false);
  const controlled = docked && wanted !== undefined;
  const full = controlled ? wanted : internalFull;
  const setFull = useCallback(
    (next: boolean) => {
      if (!controlled) setInternalFull(next);
      if (next !== full) onFullChange?.(next);
    },
    [controlled, full, onFullChange],
  );
  const say = useTranslation();
  const base = wide ? '720px' : '520px';
  // Radix hears Escape first (document, capture). While a picker inside the panel is open (combobox, select: the focused
  // element is an expanded combobox or popup trigger; an open collapsible does not count), Escape only closes that list and the panel with its unsaved input stays.
  const escape = (event: KeyboardEvent) => {
    const focused = document.activeElement;
    const picker =
      focused instanceof HTMLElement &&
      focused.getAttribute('aria-expanded') === 'true' &&
      (focused.getAttribute('role') === 'combobox' || focused.hasAttribute('aria-haspopup'));
    if (picker) {
      event.preventDefault();
      return;
    }
    content.onEscapeKeyDown?.(event);
  };
  // A wanted size from outside: resize like the toggle (phones switch the sheet to full height).
  useEffect(() => {
    if (controlled || wanted === undefined || !open) return;
    if (phone) setInternalFull(wanted);
    else panel.current?.resize(wanted ? '100%' : base);
  }, [controlled, wanted, open, phone, panel, base]);
  const toggle = useCallback(() => {
    if (phone || docked) {
      setFull(!full);
      return;
    }
    panel.current?.resize(full ? base : '100%');
  }, [phone, docked, panel, full, base, setFull]);

  // Docked, there is no dialog around it: plain heading elements instead of the dialog's title and description.
  // Docked on either side (the assistant can dock on the right too); phones keep the bottom sheet.
  const dock = docked && !phone;
  const dockTitleId = useId();
  const Title = dock ? 'h2' : SheetTitle;
  const Description = dock ? 'div' : SheetDescription;
  // Docked it is a card like the page beside it: the same background and a head of the page header's
  // height and line, so both heads sit level.
  // What someone typed into a form here is not lost to a stray click: once a form inside the panel was changed, a click beside the panel no longer closes it – for every
  // panel, without each form having to say so. The Xmark, „Cancel“ and Escape stay deliberate ways out; a form that asks
  // before discarding does that itself. A panel without a form (details, a search field) closes as before.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!open) setTouched(false);
  }, [open]);
  const touch = (event: { target: EventTarget | null }) => {
    if (!touched && event.target instanceof Element && event.target.closest('form'))
      setTouched(true);
  };
  const kept = lockOutside || touched;
  const inner = (
    <div
      onInputCapture={touch}
      onChangeCapture={touch}
      className={`flex size-full min-h-0 flex-col ${dock && !full ? 'bg-background text-foreground' : 'bg-popover text-popover-foreground'}`}
    >
      <header
        className={
          dock && !full
            ? 'box-content flex h-14 shrink-0 items-center gap-2 border-b-(length:--border-width) border-foreground/15 bg-card px-4'
            : // A head with a description keeps its buttons at the top; a title alone centers with its buttons and actions.
              `flex shrink-0 ${description ? 'items-start' : 'items-center'} gap-2 border-b-(length:--border-width) border-border/70 px-4 py-3`
        }
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {/* Docked, the head is one line high: a title that does not fit ends in „…“ instead of
              breaking inside a word. */}
          <Title
            {...(dock ? { id: dockTitleId } : {})}
            className={
              dock && !full
                ? 'truncate text-base font-semibold'
                : 'text-base font-semibold [overflow-wrap:anywhere]'
            }
          >
            {title}
          </Title>
          {description &&
            (dock ? (
              <div className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {description}
              </div>
            ) : (
              <Description asChild>
                <div className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {description}
                </div>
              </Description>
            ))}
        </div>
        {actions}
        {/* On a phone with `phoneFull` the panel is full screen already: the toggle would do nothing. */}
        {fullToggle && !(phone && phoneFull) ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={`${(dock && !full) || !description ? '' : '-mt-0.5 '}text-muted-foreground`}
            aria-pressed={full}
            aria-label={
              full
                ? say('foundationUI.sidePanel.normalSize', undefined, 'Normal size')
                : say('foundationUI.sidePanel.fullScreen', undefined, 'Full screen')
            }
            title={
              full
                ? say('foundationUI.sidePanel.normalSize', undefined, 'Normal size')
                : say('foundationUI.sidePanel.fullScreen', undefined, 'Full screen')
            }
            onClick={toggle}
          >
            {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={`${(dock && !full) || !description ? '' : '-mt-0.5 '}-mr-1 text-muted-foreground`}
          aria-label={say('foundationUI.sidePanel.close', undefined, 'Close')}
          title={say('foundationUI.sidePanel.close', undefined, 'Close')}
          onClick={() => onOpenChange(false)}
        >
          <Xmark aria-hidden="true" />
        </Button>
      </header>
      {/* Radix wraps the content in a `display: table` box that grows with its widest line; as a block it keeps the panel's
        width, so long text wraps instead of running out on the right. */}
      {fill ? (
        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${flush ? '' : 'p-4'}`}
        >
          {children}
        </div>
      ) : (
        <ScrollArea
          className={
            /* A column box: the viewport takes the body's height by flexing – on phones the sheet has only a
    max-height, so its `height: 100%` did not resolve and the body grew under the footer without scrolling. */
            `flex min-h-0 flex-1 flex-col [&>[data-slot=scroll-area-viewport]]:min-h-0 [&>[data-slot=scroll-area-viewport]]:flex-1 ${grow ? '[&>[data-slot=scroll-area-viewport]>div]:flex! [&>[data-slot=scroll-area-viewport]>div]:min-h-full [&>[data-slot=scroll-area-viewport]>div]:flex-col [&_[data-slot=scroll-area-viewport]_[data-slot=scroll-area-viewport]>div]:block!' : '[&_[data-slot=scroll-area-viewport]>div]:block!'}`
          }
        >
          <div className={`flex min-w-0 flex-col gap-5 p-4 ${grow ? 'flex-1' : ''}`}>
            {children}
          </div>
        </ScrollArea>
      )}
      {footer && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t-(length:--border-width) border-border/70 px-4 py-3">
          {footer}
        </footer>
      )}
    </div>
  );

  // Lists of pickers inside the panel open in a portal on top of the page (Base UI combobox: the tag field); a click there is
  // not „outside“ – without this the panel closed instead of picking.
  const outside = (event: { target: EventTarget | null; preventDefault(): void }) => {
    if (
      kept ||
      (event.target instanceof Element && event.target.closest('[data-slot=combobox-content]'))
    )
      event.preventDefault();
  };
  const gap = (
    <ResizablePanel id="side-panel-gap" minSize="0%">
      <div
        aria-hidden="true"
        className="size-full"
        onClick={() => {
          if (!kept) onOpenChange(false);
        }}
      />
    </ResizablePanel>
  );
  if (dock && floating)
    return (
      <FloatingPanel
        open={open}
        full={full}
        labelledBy={dockTitleId}
        onClose={() => {
          if (!controlled) setFull(false);
          onOpenChange(false);
        }}
        onEscape={escape}
        onOpened={content.onOpenAutoFocus}
      >
        {inner}
      </FloatingPanel>
    );
  if (dock)
    return (
      <DockedPanel
        side={side}
        open={open}
        full={full}
        labelledBy={dockTitleId}
        onClose={() => {
          if (!controlled) setFull(false);
          onOpenChange(false);
        }}
        onEscape={escape}
        onOpened={content.onOpenAutoFocus}
      >
        {inner}
      </DockedPanel>
    );
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !controlled) setFull(false);
        onOpenChange(next);
      }}
    >
      {phone ? (
        <SheetContent
          side="bottom"
          showCloseButton={false}
          {...content}
          onEscapeKeyDown={escape}
          onInteractOutside={outside}
          // Heights carry the `data-[side=bottom]:` prefix, or the sheet's own `data-[side=bottom]:h-auto` wins.
          // A body that fills (`fill`: its own scrolling inside) needs a fixed height – with only a maximum, the column cannot
          // size itself and its content runs over the footer. Full screen follows the visible height (dvh: browser bars, keyboard).
          className={`gap-0 overflow-hidden rounded-t-2xl p-0 ${full || phoneFull ? 'data-[side=bottom]:h-dvh max-h-dvh rounded-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]' : fill ? 'data-[side=bottom]:h-[92dvh] max-h-[92dvh]' : 'max-h-[92svh]'}`}
        >
          {full || phoneFull ? null : (
            <div
              aria-hidden="true"
              className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border"
            />
          )}
          {inner}
        </SheetContent>
      ) : (
        <SheetContent
          side={side}
          showCloseButton={false}
          {...content}
          onEscapeKeyDown={escape}
          onInteractOutside={outside}
          // The content spans the window: the free part beside the panel is transparent (the overlay shows through) and closes it.
          className="gap-0 border-0 bg-transparent p-0 shadow-none data-[side=left]:w-screen data-[side=left]:max-w-none data-[side=left]:sm:max-w-none data-[side=right]:w-screen data-[side=right]:max-w-none data-[side=right]:sm:max-w-none"
        >
          <ResizablePanelGroup orientation="horizontal">
            {side === 'left' ? null : gap}
            {side === 'left' ? null : (
              <ResizableHandle
                withHandle
                aria-label={say('foundationUI.sidePanel.resize', undefined, 'Change width')}
              />
            )}
            <ResizablePanel
              id="side-panel"
              panelRef={panel}
              defaultSize={base}
              minSize="380px"
              maxSize="100%"
              onResize={(size) => setFull(size.asPercentage >= 99.5)}
              className={`${side === 'left' ? 'border-r-(length:--border-width)' : 'border-l-(length:--border-width)'} border-border shadow-[var(--theme-shadow-overlay,var(--shadow-lg))]`}
            >
              {inner}
            </ResizablePanel>
            {side === 'left' ? (
              <ResizableHandle
                withHandle
                aria-label={say('foundationUI.sidePanel.resize', undefined, 'Change width')}
              />
            ) : null}
            {side === 'left' ? gap : null}
          </ResizablePanelGroup>
        </SheetContent>
      )}
    </Sheet>
  );
}

// Folding the workspace sidebar and allocating space to the panel form one layout change.
const dockChanged = 'bitakit:dock-change';
export function usePanelDocked() {
  return useSyncExternalStore(subscribeDock, hasDock, () => false);
}
function hasDock() {
  const { dataset } = document.documentElement;
  return dataset.dockLeft !== undefined || dataset.dockRight !== undefined;
}
function subscribeDock(listener: () => void) {
  document.addEventListener(dockChanged, listener);
  return () => document.removeEventListener(dockChanged, listener);
}
let layoutFrame = 0;
function notifyDockChanged() {
  const root = document.documentElement;
  root.dataset.dockLayoutChanging = '';
  document.dispatchEvent(new Event(dockChanged));
  // Keep the layout steady through the paint that applies the shell's matching sidebar state.
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = requestAnimationFrame(() => {
      delete root.dataset.dockLayoutChanging;
    });
  });
}

const dockKey = 'bitakit.side-panel.dock-width';
const dockMin = 360;
const pageMin = 480;
const dockGap = 8;
const savedWidth = () => {
  try {
    const value = Number(window.localStorage.getItem(dockKey));
    return value >= dockMin ? value : 440;
  } catch {
    return 440;
  }
};

/** The docked side panel, a split view: the app's sidebar keeps the far left (folded to its rail
 *  while something docks), then this panel as a card exactly like the page card – the same margins, radius, line, shadow
 *  and head height – then the page, which moves aside by `--dock-left` (theme.css). On the right the panel
 *  sits at the window's right edge and the page gives way by `--dock-right`; everything else is the same. Between the two cards sits the same
 *  shadcn Resizable handle as every other panel: the whole gap is the grip; the panel is at least 360px, the page keeps at
 *  least 480px. The width is kept per browser. Full screen covers the window. No backdrop, no focus trap – the page stays
 *  usable. Escape inside it closes it (unless a picker inside is open). */
function DockedPanel({
  side = 'left',
  open,
  full,
  labelledBy,
  onClose,
  onEscape,
  onOpened,
  children,
}: {
  side?: 'left' | 'right';
  open: boolean;
  full: boolean;
  labelledBy: string;
  onClose(): void;
  onEscape(event: KeyboardEvent): void;
  onOpened?: ContentProps['onOpenAutoFocus'];
  children: ReactNode;
}) {
  const say = useTranslation();
  // The width lives in a ref: a state update on every resize step changed the panel's defaultSize while the
  // handle was dragged, and the library dropped the drag after its first step – the handle felt locked. The page follows
  // through the CSS variable instead; the start width is read once.
  const initial = useMemo(() => (open ? savedWidth() : 440), [open]);
  const width = useRef(initial);
  const root = typeof document === 'undefined' ? null : document.documentElement;
  // The page starts after the panel (its outer margin included) and the gap with the handle.
  const flag = side === 'right' ? 'dockRight' : 'dockLeft';
  const variable = side === 'right' ? '--dock-right' : '--dock-left';
  useLayoutEffect(() => {
    if (!open || full || !root) return;
    root.dataset[flag] = '';
    root.style.setProperty(variable, `${width.current + dockGap}px`);
    notifyDockChanged();
    return () => {
      delete root.dataset[flag];
      root.style.removeProperty(variable);
      notifyDockChanged();
    };
  }, [open, full, root, flag, variable]);
  // Like a dialog opening: the owner says where focus lands (the assistant: its prompt).
  // Right beside the app's sidebar (shadcn's `sidebar-gap` holds its width, folded or open), so the sidebar keeps the far left.
  const [start, setStart] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setStart(null);
      return;
    }
    const gap = document.querySelector('[data-slot="sidebar-gap"]');
    if (!(gap instanceof HTMLElement)) {
      setStart(0);
      return;
    }
    const update = () => setStart(Math.max(0, Math.round(gap.getBoundingClientRect().right)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(gap);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [open]);
  const mounted = open && start !== null;
  useEffect(() => {
    if (mounted) onOpened?.(new Event('focus') as never);
  }, [mounted]); // eslint-disable-line react-hooks/exhaustive-deps
  const remember = useCallback(
    (next: number) => {
      if (next <= 0) return;
      const value = Math.round(next);
      if (value === width.current) return;
      width.current = value;
      document.documentElement.style.setProperty(variable, `${value + dockGap}px`);
      try {
        window.localStorage.setItem(dockKey, String(value));
      } catch {
        /* storage blocked */
      }
    },
    [variable],
  );
  if (!open || start === null) return null;
  const keys = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    onEscape(event.nativeEvent);
    if (!event.nativeEvent.defaultPrevented) onClose();
  };
  const panel = (className: string) => (
    <aside
      aria-labelledby={labelledBy}
      onKeyDown={keys}
      data-dock-enter={full ? undefined : side}
      className={`flex size-full min-w-0 overflow-hidden ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </aside>
  );
  if (full) return <div className="fixed inset-0 z-50">{panel('bg-popover')}</div>;
  const card = (
    <ResizablePanel
      key="panel"
      id="docked-panel"
      groupResizeBehavior="preserve-pixel-size"
      defaultSize={`${initial}px`}
      minSize={`${dockMin}px`}
      onResize={(size) => remember(size.inPixels)}
      // The library's inner box scrolls (overflow inline); visible here, or it cut the card's outer ring and shadow.
      className="pointer-events-auto overflow-visible!"
    >
      {/* The page card's own frame (the Shell's inset: 8px around, radius, hairline ring, surface shadow). */}
      <div className={`size-full py-2 ${side === 'right' ? 'pr-2' : 'pl-2'}`}>
        {panel(
          'rounded-xl bg-background ring-(length:--border-width) ring-foreground/10 shadow-[var(--theme-shadow-surface,var(--shadow-sm))]',
        )}
      </div>
    </ResizablePanel>
  );
  // The gap between the two cards is the handle: transparent, the grip in its middle darkens on hover and while dragging.
  const handle = (
    <ResizableHandle
      key="handle"
      withHandle
      aria-label={say('foundationUI.sidePanel.resize', undefined, 'Change width')}
      className="pointer-events-auto w-2 bg-transparent after:w-3 hover:[&>div]:bg-muted-foreground/40 data-[separator=hover]:[&>div]:bg-muted-foreground/40 data-[separator=active]:[&>div]:bg-muted-foreground/60 [&>div]:transition-colors"
    />
  );
  const page = (
    <ResizablePanel key="page" id="docked-gap" minSize={`${pageMin + start}px`}>
      <div aria-hidden="true" className="size-full" />
    </ResizablePanel>
  );
  return (
    <div
      className={`pointer-events-none fixed inset-y-0 right-0 z-40 flex overflow-clip ${side === 'right' ? 'justify-end' : 'justify-start'}`}
      style={{ left: start }}
    >
      {/* A viewport-width group keeps the card at its chosen width as the sidebar folds. The spacer absorbs the rail. */}
      <ResizablePanelGroup orientation="horizontal" className="shrink-0" style={{ width: '100vw' }}>
        {side === 'right' ? [page, handle, card] : [card, handle, page]}
      </ResizablePanelGroup>
    </div>
  );
}

/** The pop-up window of a docked panel: a card at the bottom right above the page – the page keeps its
 *  place and stays usable, no backdrop. Escape inside it closes it (unless a picker inside is open). */
function FloatingPanel({
  open,
  full,
  labelledBy,
  onClose,
  onEscape,
  onOpened,
  children,
}: {
  open: boolean;
  full: boolean;
  labelledBy: string;
  onClose(): void;
  onEscape(event: KeyboardEvent): void;
  onOpened?: ContentProps['onOpenAutoFocus'];
  children: ReactNode;
}) {
  useEffect(() => {
    if (open) onOpened?.(new Event('focus') as never);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const keys = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    onEscape(event.nativeEvent);
    if (!event.nativeEvent.defaultPrevented) onClose();
  };
  if (full)
    return (
      <aside
        aria-labelledby={labelledBy}
        onKeyDown={keys}
        className="fixed inset-0 z-50 flex bg-popover"
      >
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </aside>
    );
  return (
    <aside
      aria-labelledby={labelledBy}
      onKeyDown={keys}
      className="fixed right-4 bottom-4 z-50 flex h-[min(42rem,calc(100svh-6rem))] w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-background ring-(length:--border-width) ring-foreground/10 shadow-[var(--theme-shadow-overlay,var(--shadow-lg))] motion-safe:animate-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200"
    >
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </aside>
  );
}
