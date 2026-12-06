'use client';
import { createElement, type ReactNode, type ReactElement, type ComponentType } from 'react';
import { Direction } from 'radix-ui';
import { cn } from 'cn';
import {
  PluginSlot,
  SlotErrorBoundary,
  useBitaKit,
  useBitaKitNavigation,
  useSlot,
  type SlotView,
  type SlotErrorFallback,
} from '@bitakit/ui';
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@bitakit/ui/components';
import type { ShellAuthOptions, ShellAuthPicture } from '../options.js';

/** Every custom Shell renderer retains the standard per-contribution error boundary. */
export function renderRegion(name: string, view: SlotView, errorFallback?: SlotErrorFallback) {
  if (view.error) throw view.error;
  return view.items.flatMap((entry) =>
    entry.kind === 'component'
      ? [
          <SlotErrorBoundary
            key={entry.key}
            slot={name}
            plugin={entry.plugin}
            contribution={entry.key}
            errorFallback={errorFallback}
          >
            {createElement(entry.component, { payload: view.payload })}
          </SlotErrorBoundary>,
        ]
      : [],
  );
}
export type ShellSurfaceProps = { children?: ReactNode };
/** Shared content spacing for framed and full-page layouts; the host theme supplies visuals. */
export function ShellSurface({ children }: ShellSurfaceProps) {
  return (
    <div
      data-shell-surface=""
      className="mx-auto flex w-full min-w-0 max-w-6xl in-data-[shell-content-width=full]:max-w-none flex-1 flex-col gap-6 p-4 md:p-6"
    >
      <PluginSlot name="shell.content.before" />
      {children}
      <PluginSlot name="shell.content.after" />
    </div>
  );
}
export function ShellFullPage({
  children,
  surface: Surface = ShellSurface,
}: ShellSurfaceProps & { surface?: ComponentType<ShellSurfaceProps> }) {
  return (
    <div data-shell-layout="full-page" className="flex min-h-svh min-w-0 flex-col">
      <Surface>{children}</Surface>
    </div>
  );
}
export type ShellAuthLayoutProps = ShellSurfaceProps & {
  /** `centered` or `split`. Defaults to the Shell option `auth.layout` (`centered`). */
  layout?: 'centered' | 'split';
  /** Split: the side the page takes. Defaults to the Shell option `auth.form` (`start`). */
  form?: 'start' | 'end';
  /** Split: the picture beside the page. Defaults to the Shell options `auth.pictures` and `auth.picture`. */
  picture?: ShellAuthPicture;
  /**
   * Split: what the panel beside the page shows instead of the `shell.auth.aside` slot and the
   * picture, for a sign-in look with content of its own (slides, quotes, a video). Content that
   * fills the panel uses `absolute inset-0`; the panel clips it to the theme's radius.
   */
  aside?: ReactNode;
};

/** The picture configured for a sign-in page: its own entry in `pictures`, else `picture`. */
function authPictureFor(
  options: Pick<ShellAuthOptions, 'picture' | 'pictures'>,
  pathname: string | undefined,
): Exclude<ShellAuthPicture, string> | undefined {
  const page = pathname?.split('/').filter(Boolean).at(-1);
  const picture = (page !== undefined ? options.pictures?.[page] : undefined) ?? options.picture;
  return typeof picture === 'string' ? { src: picture } : picture;
}

/**
 * The picture the Shell options give the current sign-in page (`auth.pictures` by the last
 * segment of its path, else `auth.picture`), for frames that show one; `undefined` without.
 */
export function useShellAuthPicture() {
  const config = useBitaKit().runtime.configuration.plugin('shell');
  const { pathname } = useBitaKitNavigation();
  return authPictureFor(
    {
      picture: config.get('auth.picture', undefined) as ShellAuthPicture | undefined,
      pictures: config.get('auth.pictures', undefined) as
        | Readonly<Record<string, ShellAuthPicture>>
        | undefined,
    },
    pathname,
  );
}

/**
 * Marks an element that lies over a picture or a video (a caption, a control) as frosted glass:
 * Shell's styles blur and darken what shows through and make the element's text white, whatever
 * the theme: the one place where frames do not use the theme's colors.
 */
export const glassSurface = { 'data-shell-glass': '' } as const;

/**
 * The title and text of a picture or a video, on frosted glass over its lower edge. Renders
 * nothing without either; the picture's container is `relative`.
 */
export function ShellPictureCaption({ title, text }: { title?: string; text?: string }) {
  if (!title && !text) return null;
  return (
    <div className="absolute inset-x-4 bottom-4 xl:inset-x-6 xl:bottom-6">
      <div {...glassSurface} className="flex max-w-lg flex-col gap-1.5 rounded-card p-5 xl:p-6">
        {title ? <p className="text-xl font-semibold text-balance xl:text-2xl">{title}</p> : null}
        {text ? <p className="text-sm text-pretty text-white/80">{text}</p> : null}
      </div>
    </div>
  );
}

/**
 * A picture that covers the panel beside a sign-in page, with its title and text on frosted
 * glass over the lower edge (`ShellPictureCaption`).
 */
export function ShellPicture({ src, alt = '', title, text }: Exclude<ShellAuthPicture, string>) {
  return (
    <>
      <img alt={alt} src={src} className="absolute inset-0 size-full object-cover" />
      <ShellPictureCaption title={title} text={text} />
    </>
  );
}

/**
 * Marks the element that holds a sign-in page in a frame that is itself the page's surface (the
 * split frame and frames like it): a sign-in form inside shows flat, without a card of its own.
 * Shell's styles flatten a `Card` of `@bitakit/ui/components`; a sign-in package flattens its own.
 * A frame whose surface is not the page's background (a card) also sets `--auth-surface` and
 * `--auth-surface-foreground` on the element, so what the form paints in its card's color matches.
 */
export const flatAuthSurface = { 'data-auth-surface': 'flat' } as const;

/**
 * Shell's default `layout.auth`. `centered`: a narrow centered column with the brand above the
 * page. `split`: the brand and the page in one half, and from `lg` a panel in the other that
 * shows the `shell.auth.aside` slot, otherwise the page's picture (`auth.pictures`,
 * `auth.picture`), or what a look hands it as `aside`; phones show the page alone. The page keeps
 * the same narrow width in both and shows flat in the split frame (`flatAuthSurface`).
 */
export function ShellAuthLayout({
  children,
  layout,
  form,
  picture,
  aside: content,
}: ShellAuthLayoutProps) {
  const config = useBitaKit().runtime.configuration.plugin('shell');
  const split = (layout ?? config.get('auth.layout', 'centered')) === 'split';
  const brand = useSlot('shell.brand');
  const aside = useSlot('shell.auth.aside');
  const configured = useShellAuthPicture();
  if (!split)
    return (
      <div
        data-shell-layout="auth"
        className="flex min-h-svh min-w-0 flex-col items-center justify-center bg-muted p-6 md:p-10"
      >
        <div className="flex w-full max-w-sm flex-col gap-6">
          {brand.items.length ? (
            <div className="flex justify-center">
              <PluginSlot name="shell.brand" />
            </div>
          ) : null}
          {children}
        </div>
      </div>
    );
  const end = (form ?? config.get('auth.form', 'start')) === 'end';
  const shown = picture === undefined ? configured : authPictureFor({ picture }, undefined);
  return (
    <div
      data-shell-layout="auth"
      data-shell-auth="split"
      className="grid min-h-svh min-w-0 lg:grid-cols-2"
    >
      <div className={cn('flex min-w-0 flex-col gap-6 p-6 md:p-10', end && 'lg:order-last')}>
        {/* Without a brand the page has the half to itself. */}
        {brand.items.length ? (
          <div className="flex justify-center md:justify-start">
            <PluginSlot name="shell.brand" />
          </div>
        ) : null}
        <div className="flex flex-1 items-center justify-center">
          <div {...flatAuthSurface} className="flex w-full max-w-sm flex-col gap-6">
            {children}
          </div>
        </div>
      </div>
      {/* The panel sits inside the page's margin, with the theme's surface radius. */}
      <aside className="relative hidden min-w-0 p-3 lg:flex">
        <div className="relative isolate flex flex-1 flex-col items-center justify-center gap-6 overflow-hidden rounded-card bg-muted p-10">
          {content !== undefined ? (
            content
          ) : aside.items.length ? (
            <PluginSlot name="shell.auth.aside" />
          ) : shown ? (
            <ShellPicture {...shown} />
          ) : null}
        </div>
      </aside>
    </div>
  );
}
/** Shell's default `layout.error`: the page centered, without navigation. */
export function ShellErrorLayout({ children }: ShellSurfaceProps) {
  return (
    <div
      data-shell-layout="error"
      className="flex min-h-svh min-w-0 flex-col items-center justify-center p-6 md:p-10"
    >
      <div className="flex w-full max-w-lg flex-col gap-6">{children}</div>
    </div>
  );
}
export function ShellFooter({ children }: ShellSurfaceProps) {
  return (
    <footer className="flex min-w-0 flex-wrap items-center gap-3 px-4 py-2 empty:hidden">
      <PluginSlot name="shell.footer" />
      {children}
    </footer>
  );
}
/** A row is an ordinary contribution. Context targets its regions without numbered global slots. */
export function ShellHeaderRow({
  id,
  start,
  end,
}: {
  id: string;
  start?: ReactNode;
  end?: ReactNode;
}) {
  const payload = { rowId: id };
  const leading = useSlot('shell.header.row.start', { payload });
  const trailing = useSlot('shell.header.row.end', { payload });
  const left = renderRegion('shell.header.row.start', leading);
  const right = renderRegion('shell.header.row.end', trailing);
  if (!left.length && !right.length && start == null && end == null) return null;
  return (
    <div
      data-shell-row={id}
      className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-2"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {start}
        {left}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {right}
        {end}
      </div>
    </div>
  );
}
export type ShellDrawerProps = {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  trigger: ReactElement;
  children?: ReactNode;
  footer?: ReactNode;
  side?: 'start' | 'end';
  dir?: 'ltr' | 'rtl';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
/** Radix Sheet owns focus, dismissal and modality. An ID scopes contribution predicates. */
export function ShellDrawer({
  id,
  title,
  description,
  trigger,
  children,
  footer,
  side = 'end',
  dir,
  open,
  onOpenChange,
}: ShellDrawerProps) {
  const direction = Direction.useDirection(dir);
  const payload = { drawerId: id };
  const physical = (side === 'start') === (direction === 'ltr') ? 'left' : 'right';
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side={physical}
        dir={direction}
        {...(description == null ? { 'aria-describedby': undefined } : {})}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description != null && <SheetDescription>{description}</SheetDescription>}
          <PluginSlot name="shell.drawer.header" payload={payload} />
        </SheetHeader>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {children}
          <PluginSlot name="shell.drawer.body" payload={payload} />
        </div>
        <SheetFooter>
          <PluginSlot name="shell.drawer.footer" payload={payload} />
          {footer}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
