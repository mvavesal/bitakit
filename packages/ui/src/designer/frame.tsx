'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Direction } from 'radix-ui';
import { Button } from '../components/primitives/button.js';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../components/primitives/sheet.js';
import { useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import { DesignerFullscreen } from './fullscreen.js';
import Tuning from 'reicon-react/icons/Tuning';

import { SidePanel } from '../components/primitives/side-panel.js';
import { DesignerToolbar } from './toolbar.js';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '../components/primitives/resizable.js';
import { cardSurface } from '../components/primitives/card-surface.js';

/** `propertiesKey`: what the properties are about (the selected block …) – when it changes to something, a panel the person
 *  hid shows again (docked only; a drawer never opens by itself). */
export type DesignerFrameProps = {
  toolbar: ReactNode;
  header?: ReactNode;
  headerFullscreenOnly?: boolean;
  fullscreenCanvas?: boolean;
  /** 2026-11-30: the full-screen toggle goes to the canvas's floating controls (read with useDesignerFullscreenToggle), as on the blueprint board. */
  fullscreenInControls?: boolean;
  flushCanvas?: boolean;
  properties?: ReactNode;
  propertiesKey?: string;
  onPropertiesClose?(): void;
  children: ReactNode;
  say(key: string): string;
  layoutId: string;
};

/** The properties panel of the designer around you (user 2026-11-11: „hide/show with animation“): whether the person sees it
 *  right now – docked beside the canvas, or the drawer on narrow screens – and showing or hiding it. For a toolbar button that
 *  toggles it and for the panel's own close button. Null outside a DesignerFrame. */
export type DesignerProperties = { visible: boolean; show(): void; hide(): void };
const DesignerPropertiesContext = createContext<DesignerProperties | null>(null);
export const useDesignerProperties = () => useContext(DesignerPropertiesContext);
const DesignerFullscreenToggleContext = createContext<ReactNode>(null);
/** The frame's full-screen toggle, for a canvas that shows it in its floating controls (`fullscreenInControls`). */
export const useDesignerFullscreenToggle = () => useContext(DesignerFullscreenToggleContext);

/** The properties as a drawer on a narrow screen: a sheet from the end side with a Done button. */
function PropertiesDrawer({
  title,
  open,
  onOpenChange,
  trigger,
  footer,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  trigger: ReactElement;
  footer: ReactNode;
  children: ReactNode;
}) {
  const direction = Direction.useDirection();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side={direction === 'ltr' ? 'right' : 'left'}
        dir={direction}
        aria-describedby={undefined}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {children}
        </div>
        <SheetFooter>{footer}</SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// Shared designer frame: the same docked properties, responsive drawer and fullscreen controls.
export function DesignerFrame(props: DesignerFrameProps) {
  // Hidden by the person (the panel's close button, a toolbar toggle): kept across full screen; a new selection shows it again.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (props.propertiesKey) setHidden(false);
  }, [props.propertiesKey]);
  return (
    <DesignerFullscreen
      title={props.say('title')}
      description={props.say('subtitle')}
      enterLabel={props.say('fullscreen')}
      exitLabel={props.say('exitFullscreen')}
    >
      {(full, toggle) => (
        <Desk
          {...props}
          full={full}
          fullscreenButton={toggle}
          hidden={hidden}
          setHidden={setHidden}
        />
      )}
    </DesignerFullscreen>
  );
}
function Desk({
  toolbar,
  header,
  headerFullscreenOnly,
  fullscreenCanvas,
  fullscreenInControls,
  flushCanvas,
  properties,
  onPropertiesClose,
  children,
  say,
  layoutId,
  full,
  fullscreenButton,
  hidden,
  setHidden,
}: DesignerFrameProps & {
  full: boolean;
  fullscreenButton: ReactNode;
  hidden: boolean;
  setHidden(value: boolean): void;
}) {
  const [lastProperties, setLastProperties] = useState(properties);
  useEffect(() => {
    if (properties) {
      setLastProperties(properties);
      return;
    }
    const timer = window.setTimeout(() => setLastProperties(undefined), 500);
    return () => window.clearTimeout(timer);
  }, [properties]);
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drawer, setDrawer] = useState(false);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const floating = full && !!fullscreenCanvas;
  const docked = width >= 940 && !floating;
  const split = useDefaultLayout({
    id: layoutId,
    panelIds: ['email', 'properties'],
    storage: typeof window === 'undefined' ? undefined : window.localStorage,
  });
  // Docked, the panel slides shut and open (2026-11-11): the canvas stays mounted and takes the room; the sizes are animated only
  // for that move, never while the person drags the handle. A panel that starts shut starts shut (no move on the first paint).
  const open = !!properties && !hidden;
  const panel = usePanelRef();
  const [moving, setMoving] = useState(false);
  const movingNow = useRef(false);
  const [startLayout] = useState(() => (open ? undefined : { email: 100, properties: 0 }));
  // A panel that started shut has no width of its own yet: its first opening takes the person's stored width, else the default.
  const sized = useRef(!startLayout);
  useEffect(() => {
    const handle = panel.current;
    if (!docked || !handle || open === !handle.isCollapsed()) return;
    movingNow.current = true;
    setMoving(true);
    // One frame later, so the transition is already on the panels when their sizes change.
    const frame = window.requestAnimationFrame(() => {
      if (!open) {
        handle.collapse();
        return;
      }
      handle.expand();
      if (!sized.current) {
        sized.current = true;
        const stored = split.defaultLayout?.properties;
        handle.resize(stored && stored > 0.5 ? `${stored}%` : width >= 940 ? '272px' : '256px');
      }
    });
    const timer = window.setTimeout(() => {
      movingNow.current = false;
      setMoving(false);
    }, 280);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      movingNow.current = false;
    };
  }, [open, docked, panel]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = useCallback(() => {
    setHidden(false);
    if (!docked && !floating) setDrawer(true);
  }, [setHidden, docked, floating]);
  const hide = useCallback(() => {
    setHidden(true);
    setDrawer(false);
  }, [setHidden]);
  const control = useMemo<DesignerProperties>(
    () => ({
      visible: docked ? open : floating ? !!properties : drawer && !!properties,
      show,
      hide,
    }),
    [docked, open, floating, properties, drawer, show, hide],
  );
  const canvas = (
    <section aria-label={say('design')} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {(!headerFullscreenOnly || full) && header}
      <DesignerToolbar>
        {toolbar}
        {!fullscreenInControls && fullscreenButton}
        {!docked && !floating && properties && (
          <PropertiesDrawer
            title={say('properties')}
            open={drawer}
            onOpenChange={setDrawer}
            trigger={
              <Button
                data-slot="button"
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={say('properties')}
              >
                <Tuning />
              </Button>
            }
            footer={<Button onClick={() => setDrawer(false)}>{say('done')}</Button>}
          >
            <div className="-mx-4">{properties}</div>
          </PropertiesDrawer>
        )}
        {/* 2026-11-11: while the drawer is shut the properties stay mounted, out of sight and out of reach – so „the selected
          object“ is still known to whoever reads the open Inspectors (the assistant beside a narrow designer). */}
        {!docked && !floating && properties && !drawer && (
          <div hidden inert aria-hidden="true">
            {properties}
          </div>
        )}
      </DesignerToolbar>
      <div
        className={`relative min-w-0 ${flushCanvas ? '' : 'p-3 sm:p-5'} ${full ? 'min-h-0 flex-1' : ''} ${fullscreenCanvas ? `${full ? 'min-h-0 flex-1' : 'min-h-[650px] flex-1'} flex flex-col overflow-hidden [&>div:first-child]:min-h-0 [&>div:first-child]:flex-1` : full ? 'overflow-y-auto overscroll-contain' : ''}`}
      >
        <DesignerFullscreenToggleContext.Provider
          value={fullscreenInControls ? fullscreenButton : null}
        >
          {children}
        </DesignerFullscreenToggleContext.Provider>
        {floating && (
          <SidePanel
            open={!!properties}
            onOpenChange={(open) => {
              if (!open) onPropertiesClose?.();
            }}
            title={say('properties')}
          >
            {properties ?? lastProperties}
          </SidePanel>
        )}
      </div>
    </section>
  );
  const visible = { overflow: 'visible' } as const;
  return (
    <DesignerPropertiesContext.Provider value={control}>
      <div ref={root} className={`min-w-0 ${full ? 'flex min-h-0 flex-1 flex-col p-3' : ''}`}>
        <div
          className={`${cardSurface} flex min-w-0 overflow-clip bg-muted/40 ${full ? 'min-h-0 flex-1' : ''}`}
        >
          {docked ? (
            <ResizablePanelGroup
              orientation="horizontal"
              defaultLayout={startLayout ?? split.defaultLayout}
              // A shut panel is no layout to remember: the person's own width stays stored.
              onLayoutChanged={(layout, meta) => {
                if ((layout.properties ?? 0) > 0.5) split.onLayoutChanged(layout, meta);
              }}
              className={
                moving
                  ? '[&>[data-panel]]:transition-[flex-grow] [&>[data-panel]]:duration-200 [&>[data-panel]]:ease-out motion-reduce:[&>[data-panel]]:transition-none'
                  : undefined
              }
              style={{ overflow: 'visible', height: full ? '100%' : 'auto' }}
            >
              <ResizablePanel
                id="email"
                minSize="320px"
                style={{ ...visible, display: 'flex', flexDirection: 'column' }}
              >
                {canvas}
              </ResizablePanel>
              <ResizableHandle
                withHandle
                aria-label={say('resizeProperties')}
                disabled={!open}
                className={open ? undefined : 'pointer-events-none opacity-0'}
              />
              <ResizablePanel
                id="properties"
                panelRef={panel}
                collapsible
                collapsedSize={0}
                defaultSize={width >= 940 ? '272px' : '256px'}
                minSize="240px"
                maxSize="60%"
                style={open && !moving ? visible : { overflow: 'hidden' }}
                // Dragged shut by the person: the same as hiding it.
                onResize={(size) => {
                  if (size.inPixels < 1 && open && !movingNow.current) setHidden(true);
                }}
              >
                {/* Keeps its width while the panel slides (no text reflow) and fades with it; out of reach while shut. */}
                <aside
                  aria-label={say('properties')}
                  aria-hidden={!open}
                  inert={!open}
                  className={`min-w-60 bg-card transition-opacity duration-200 motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0'} ${full ? 'h-full' : 'min-h-full'}`}
                >
                  <div
                    className={
                      full
                        ? 'flex h-full min-h-0 flex-col'
                        : 'sticky top-4 flex flex-col [--panel-scroll-max:calc(100dvh-5rem)]'
                    }
                  >
                    {properties ?? lastProperties}
                  </div>
                </aside>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col">{canvas}</div>
          )}
        </div>
      </div>
    </DesignerPropertiesContext.Provider>
  );
}
