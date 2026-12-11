'use client';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ElementType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import MenuIcon from 'reicon-react/icons/Menu';
import type { BitaKitRuntime } from '@bitakit/core';
import {
  useCurrentPage,
  useBitaKit,
  useBitaKitNavigation,
  useNavigation,
  useSetting,
  useSlot,
  PluginSlot,
  useTranslation,
  type ActionControl,
  type Navigation,
} from '@bitakit/ui';
import {
  ActionBadge,
  AppBar,
  Button,
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  navigationMenuTriggerStyle,
  useSidebar,
} from '@bitakit/ui/components';
import {
  renderRegion,
  ShellSurface,
  ShellFullPage,
  ShellAuthLayout,
  ShellErrorLayout,
  ShellPicture,
  ShellPictureCaption,
  ShellFooter,
  ShellHeaderRow,
  ShellDrawer,
  type ShellSurfaceProps,
} from './regions.js';
import {
  defaultFrame,
  type ShellFrame,
  type ShellLayout,
  type ShellNavbarStyle,
  type ShellSidebarCollapse,
  type ShellSidebarSide,
  type ShellSidebarStyle,
} from '../appearance.js';
import { ShellToolbar } from './toolbar.js';

export type NavigationItemProps = {
  /** A bound navigation action from `useNavigation`. */
  item: ActionControl;
  /** The action's href matches the current pathname. */
  active: boolean;
  /**
   * `sidebar`: inside `SidebarMenuItem`. `navbar`: inside `NavigationMenuItem`, in the bar or,
   * on phones, stacked in the navbar layout's drawer.
   */
  layout: ShellLayout;
};
export type AppShellSidebarProps = {
  /** Explicit Action slot; defaults to AppShell, then the Shell option. */
  navigationSlot?: string;
  /** Before the `sidebar.header` slot, for example the brand. */
  header?: ReactNode;
  /** After the `sidebar.footer` slot, for example the account menu. */
  footer?: ReactNode;
  /**
   * The sidebar's surface, side and what it leaves when collapsed. Each defaults to
   * `useShellFrame()`: people's Layout setting under Shell's own frame, the app's configured
   * `frame` option in a frame that replaces it. A frame names a prop to keep it fixed. On the right it stays first in the document: `AppShell` reverses
   * the row of a sidebar that is its direct child.
   */
  variant?: ShellSidebarStyle;
  side?: ShellSidebarSide;
  collapse?: ShellSidebarCollapse;
};
export type AppShellTopBarProps = {
  navigationSlot?: string;
  /** Navbar layout: the start of the bar. */
  brand?: ReactNode;
  /** Sidebar layout: next to the sidebar trigger, for example the page title. */
  header?: ReactNode;
  /** The end of the bar, after the `app-bar.end` slot. */
  end?: ReactNode;
  /**
   * Which bar to draw: `sidebar` (sidebar trigger and `header`) or `navbar` (`brand` and the
   * navigation). Defaults to `useShellFrame().navigation`; a frame names it to keep its bar.
   */
  layout?: ShellLayout;
  /** Navbar bar: where the links are. Defaults to `useShellFrame().navbar`. */
  navbar?: ShellNavbarStyle;
  /** Sidebar bar: the side of the sidebar its trigger opens. Defaults to `useShellFrame()`. */
  sidebarSide?: ShellSidebarSide;
};
export type AppShellContentProps = {
  children?: ReactNode;
  /** Above the page inside the content area; the sidebar layout puts the top bar here. */
  topBar?: ReactNode;
};
/** Replacements for the default parts. Define the map outside render to keep component identity. */
export type AppShellComponents = {
  Sidebar?: ComponentType<AppShellSidebarProps>;
  TopBar?: ComponentType<AppShellTopBarProps>;
  Content?: ComponentType<AppShellContentProps>;
  Surface?: ComponentType<ShellSurfaceProps>;
  Footer?: ComponentType<ShellSurfaceProps>;
  NavigationItem?: ComponentType<NavigationItemProps>;
};
export type AppShellProps = {
  children?: ReactNode;
  /** Explicit Action slot; defaults to the Shell option navigationSlot. */
  navigationSlot?: string;
  components?: AppShellComponents;
  /** Sidebar header in the sidebar layout, start of the top bar in the navbar layout. */
  brand?: ReactNode;
  /** Sidebar footer in the sidebar layout, end of the top bar in the navbar layout. */
  account?: ReactNode;
  /** Next to the sidebar trigger in the sidebar layout. */
  header?: ReactNode;
  /**
   * The layout family instead of the current page's `export const layout`, for routes outside
   * plugin pages such as the framework's not-found and error files: `'error'`, `'auth'`, ...
   */
  layout?: string;
};

type NamedLayouts = Readonly<Record<string, ComponentType<{ children?: ReactNode }>>>;
type ShellScope = {
  navigationSlot?: string;
  components: AppShellComponents;
  /** Rendering inside a named page layout: a nested AppShell draws the frame. */
  inLayout: boolean;
  /** What the app handed to `<AppShell>`; `AppShell.Brand`, `.Account` and `.Header` show it. */
  brand?: ReactNode;
  account?: ReactNode;
  header?: ReactNode;
};
const noComponents: AppShellComponents = {};
const defaultSlot = 'shell.navigation';
const ShellContext = createContext<ShellScope>({ components: noComponents, inLayout: false });
/** The sidebar around a navigation entry: whether it collapses to icons, and its side. */
const SidebarLook = createContext<{ icons: boolean; side: ShellSidebarSide }>({
  icons: false,
  side: 'left',
});

function requireShell(runtime: BitaKitRuntime) {
  if (!runtime.settings.has('shell.layout'))
    throw new Error(
      'AppShell needs the Shell plugin. Add @bitakit/shell to the app dependencies so discovery installs it, or add shellPlugin() to the plugins.',
    );
}
/**
 * The frame settings as they apply now: people's Layout settings while Shell's own frame renders,
 * otherwise the app's configured frame (the Shell option `frame`). People have no choice when the
 * app keeps the frame fixed (`frame.userChoice: false`) or when a frame replaces Shell's
 * (`layout.app`), because Settings → Layout then offers none of these settings: a value stored
 * earlier must not reach a part the person can no longer change. The parts read this hook for the
 * props a frame leaves out.
 */
export function useShellFrame(): ShellFrame {
  const { runtime } = useBitaKit();
  requireShell(runtime);
  const config = runtime.configuration.plugin('shell');
  const replaced = useSlot('layout.app').items.length > 0;
  const chosen: ShellFrame = {
    navigation: useSetting('shell.layout').value as ShellFrame['navigation'],
    sidebar: useSetting('shell.sidebar').value as ShellFrame['sidebar'],
    sidebarSide: useSetting('shell.sidebarSide').value as ShellFrame['sidebarSide'],
    sidebarCollapse: useSetting('shell.sidebarCollapse').value as ShellFrame['sidebarCollapse'],
    navbar: useSetting('shell.navbar').value as ShellFrame['navbar'],
  };
  if (!replaced && config.get('frame.userChoice', true)) return chosen;
  const { userChoice: _, ...configured } = config.get('frame', defaultFrame) as ShellFrame & {
    userChoice?: boolean;
  };
  return configured;
}
/** Where the navigation is: `sidebar` or `navbar` (`useShellFrame().navigation`). */
export function useShellLayout(): ShellLayout {
  return useShellFrame().navigation;
}
function useShellNavigationSlot(slot: string | undefined): string {
  const { runtime } = useBitaKit();
  const scope = useContext(ShellContext);
  const explicit = slot ?? scope.navigationSlot;
  if (explicit) return explicit;
  requireShell(runtime);
  return runtime.configuration.plugin('shell').get('navigationSlot', defaultSlot);
}
/**
 * The app's navigation for a frame that draws its own entries: the Actions of the navigation slot
 * (`<AppShell navigationSlot>`, else the Shell option, else `shell.navigation`) with the router
 * bindings of `useNavigation`. Shell's own parts read the same slot, so a frame never names one.
 */
export function useShellNavigation(slot?: string): Navigation {
  return useNavigation(useShellNavigationSlot(slot));
}
/**
 * One navigation entry: a link for actions with an href, otherwise a button. The Action's `badge`
 * follows the title, at the row's end in the sidebar.
 */
function NavigationItem({ item, active, layout }: NavigationItemProps) {
  const { Link } = useBitaKitNavigation();
  const Icon = item.icon;
  const sidebar = layout === 'sidebar';
  const { icons } = useContext(SidebarLook);
  // A sidebar collapsed to icons shows the icon alone: the title stays for screen readers, and an
  // entry without an icon shows its first letter. The letter is drawn by CSS, so the entry's text
  // stays its title.
  const label = (
    <>
      {Icon ? (
        <Icon aria-hidden="true" className="shrink-0" />
      ) : sidebar && icons && typeof item.title === 'string' ? (
        <span
          aria-hidden="true"
          data-initial={item.title.trim().charAt(0).toLocaleUpperCase()}
          className="hidden group-data-[collapsible=icon]:inline group-data-[collapsible=icon]:before:content-[attr(data-initial)]"
        />
      ) : null}
      <span className={cn('truncate', sidebar && 'group-data-[collapsible=icon]:sr-only')}>
        {item.title}
      </span>
      <ActionBadge
        badge={item.badge}
        className={sidebar ? 'ms-auto group-data-[collapsible=icon]:hidden' : undefined}
      />
    </>
  );
  let control;
  if (item.href === undefined) control = <button {...item.props()}>{label}</button>;
  else {
    // Internal links use the framework link; external and disabled ones stay anchors.
    const Anchor: ElementType = Link && !item.disabled && !/^https?:/i.test(item.href) ? Link : 'a';
    control = (
      <Anchor {...item.linkProps()} aria-current={active ? 'page' : undefined}>
        {label}
      </Anchor>
    );
  }
  return layout === 'navbar' ? (
    <NavigationMenuLink
      asChild
      active={active}
      className={cn(navigationMenuTriggerStyle(), 'max-w-[calc(100vw-3rem)]')}
    >
      {control}
    </NavigationMenuLink>
  ) : (
    <CollapsedTitle title={item.title}>
      <Button
        asChild
        variant={active ? 'secondary' : 'ghost'}
        className="w-full justify-start group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
      >
        {control}
      </Button>
    </CollapsedTitle>
  );
}

/**
 * A sidebar entry's title as a tooltip while the sidebar is collapsed to icons, where the entry
 * shows no text. Everywhere else the entry renders as it is.
 */
function CollapsedTitle({ title, children }: { title: ReactNode; children: ReactElement }) {
  const look = useContext(SidebarLook);
  return look.icons ? (
    <IconTitle title={title} side={look.side}>
      {children}
    </IconTitle>
  ) : (
    children
  );
}
function IconTitle({
  title,
  side,
  children,
}: {
  title: ReactNode;
  side: ShellSidebarSide;
  children: ReactElement;
}) {
  const { state, isMobile } = useSidebar();
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side === 'right' ? 'left' : 'right'}
        hidden={state !== 'collapsed' || isMobile}
      >
        {title}
      </TooltipContent>
    </Tooltip>
  );
}

/** One explicit navigation group; its Action slot still owns placement. */
function AppShellNavigationGroup({
  id,
  title,
  navigationSlot,
}: {
  id: string;
  title: ReactNode;
  navigationSlot: string;
}) {
  const navigation = useNavigation(navigationSlot);
  const Item = useContext(ShellContext).components.NavigationItem ?? NavigationItem;
  if (navigation.error) throw navigation.error;
  if (!navigation.items.length) return null;
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{title}</SidebarGroupLabel>
      <PluginSlot name="shell.navigation.group.before" payload={{ groupId: id }} />
      <SidebarMenu>
        {navigation.items.map((item) => (
          <SidebarMenuItem key={item.key}>
            <Item item={item} active={navigation.isActive(item.href)} layout="sidebar" />
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
      <PluginSlot name="shell.navigation.group.after" payload={{ groupId: id }} />
    </SidebarGroup>
  );
}

/** Vertical navigation with the `sidebar.header` and `sidebar.footer` slots; a drawer on mobile. */
function AppShellSidebar({
  navigationSlot,
  header,
  footer,
  variant,
  side: namedSide,
  collapse,
}: AppShellSidebarProps) {
  const t = useTranslation();
  const navigation = useNavigation(useShellNavigationSlot(navigationSlot));
  const { state } = useSidebar();
  const payload = { collapsed: state === 'collapsed' };
  const top = useSlot('sidebar.header', { payload });
  const bottom = useSlot('sidebar.footer', { payload });
  const brand = useSlot('shell.brand');
  const Item = useContext(ShellContext).components.NavigationItem ?? NavigationItem;
  const frame = useShellFrame();
  const style = variant ?? frame.sidebar;
  const side = namedSide ?? frame.sidebarSide;
  const icons = (collapse ?? frame.sidebarCollapse) === 'icons';
  const look = useMemo(() => ({ icons, side }), [icons, side]);
  const { setOpenMobile } = useSidebar();
  // The mobile drawer closes after navigating.
  useEffect(() => setOpenMobile(false), [navigation.pathname, setOpenMobile]);
  const label = t('shell.ui.navigation', undefined, 'Main navigation');
  if (navigation.error) throw navigation.error;
  if (top.error) throw top.error;
  if (bottom.error) throw bottom.error;
  return (
    <Sidebar
      variant={style === 'classic' ? 'sidebar' : style}
      side={side}
      collapsible={icons ? 'icon' : 'offcanvas'}
      mobileTitle={label}
      mobileDescription={t(
        'shell.ui.navigationDescription',
        undefined,
        'Links to the areas of this app.',
      )}
    >
      {/* Collapsed to icons, every entry has a tooltip: a frame that composes the sidebar inside a
          bare SidebarProvider has no TooltipProvider of Shell's above it. */}
      <TooltipProvider>
        <SidebarLook.Provider value={look}>
          {header != null || top.items.length || brand.items.length ? (
            // Collapsed to icons, the header and footer keep their leading icon or picture. What the
            // app puts here (the brand, the account menu) is never wider than the sidebar: a long
            // name ends in "…" inside it instead of running out of the frame.
            <SidebarHeader className="*:max-w-full group-data-[collapsible=icon]:overflow-hidden">
              {header}
              <PluginSlot name="shell.brand" />
              {renderRegion('sidebar.header', top)}
            </SidebarHeader>
          ) : null}
          <SidebarContent>
            {navigation.items.length ? (
              <nav aria-label={label}>
                <SidebarGroup>
                  <SidebarGroupLabel>{label}</SidebarGroupLabel>
                  <PluginSlot name="shell.navigation.group.before" payload={{ groupId: 'main' }} />
                  <SidebarMenu>
                    {navigation.items.map((item) => (
                      <SidebarMenuItem key={item.key}>
                        <Item
                          item={item}
                          active={navigation.isActive(item.href)}
                          layout="sidebar"
                        />
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                  <PluginSlot name="shell.navigation.group.after" payload={{ groupId: 'main' }} />
                </SidebarGroup>
              </nav>
            ) : null}
            <PluginSlot name="sidebar.body" payload={payload} />
          </SidebarContent>
          {bottom.items.length || footer != null ? (
            <SidebarFooter className="*:max-w-full group-data-[collapsible=icon]:overflow-hidden">
              {renderRegion('sidebar.footer', bottom)}
              {footer}
            </SidebarFooter>
          ) : null}
          {/* The edge of a sidebar that collapses to icons opens and closes it. */}
          {icons ? (
            <SidebarRail
              aria-label={t('shell.ui.toggle', undefined, 'Toggle navigation')}
              title={t('shell.ui.toggle', undefined, 'Toggle navigation')}
            />
          ) : null}
        </SidebarLook.Provider>
      </TooltipProvider>
    </Sidebar>
  );
}

/**
 * The navbar layout's links on phones (below `md`): a menu button that opens them in the Shell
 * drawer, stacked. The drawer closes when the route changes.
 */
function NavbarMenu({
  items,
  isActive,
}: {
  items: readonly (ActionControl & { key: string })[];
  isActive: (href: string | undefined) => boolean;
}) {
  const t = useTranslation();
  const { pathname } = useBitaKitNavigation();
  const Item = useContext(ShellContext).components.NavigationItem ?? NavigationItem;
  // Open for one route only, so following a link closes it without an effect.
  const [openAt, setOpenAt] = useState<string | undefined | null>(null);
  return (
    <span className="md:hidden">
      <ShellDrawer
        id="navigation"
        side="start"
        title={t('shell.ui.navigation', undefined, 'Main navigation')}
        description={t(
          'shell.ui.navigationDescription',
          undefined,
          'Links to the areas of this app.',
        )}
        open={openAt === pathname}
        onOpenChange={(open) => setOpenAt(open ? pathname : null)}
        trigger={
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('shell.ui.toggle', undefined, 'Toggle navigation')}
          >
            <MenuIcon aria-hidden="true" />
          </Button>
        }
      >
        {/* The bar's own items, stacked: a vertical navigation menu with the navbar items, so a
            custom NavigationItem shows the same links here as in the bar. */}
        <NavigationMenu
          orientation="vertical"
          viewport={false}
          aria-label={t('shell.ui.navigation', undefined, 'Main navigation')}
          className="max-w-none items-stretch justify-start"
        >
          <NavigationMenuList className="flex-col items-start justify-start gap-1">
            {items.map((item) => (
              <NavigationMenuItem key={item.key}>
                <Item item={item} active={isActive(item.href)} layout="navbar" />
              </NavigationMenuItem>
            ))}
          </NavigationMenuList>
        </NavigationMenu>
      </ShellDrawer>
    </span>
  );
}

/**
 * The app bar. Sidebar layout: sidebar trigger and `header`. Navbar layout: `brand`, the
 * navigation menu and `end`. `AppBar` renders the `app-bar.end` slot in both layouts.
 */
function AppShellTopBar({
  navigationSlot,
  brand,
  header,
  end,
  layout: named,
  navbar,
  sidebarSide,
}: AppShellTopBarProps) {
  const t = useTranslation();
  const frame = useShellFrame();
  const layout = named ?? frame.navigation;
  const navigation = useNavigation(useShellNavigationSlot(navigationSlot));
  const Item = useContext(ShellContext).components.NavigationItem ?? NavigationItem;
  if (navigation.error) throw navigation.error;
  if (layout === 'sidebar') {
    // The trigger sits at the bar's edge next to the sidebar it opens.
    const trigger = (
      <SidebarTrigger aria-label={t('shell.ui.toggle', undefined, 'Toggle navigation')} />
    );
    const right = (sidebarSide ?? frame.sidebarSide) === 'right';
    return (
      <AppBar
        left={
          <>
            {right ? null : trigger}
            <PluginSlot name="shell.header.start" />
            {header}
          </>
        }
        center={<PluginSlot name="shell.header.center" />}
        right={
          <>
            <ShellToolbar />
            <PluginSlot name="shell.header.end" />
            {end}
            {right ? trigger : null}
          </>
        }
        bottom={<PluginSlot name="shell.header.rows" />}
      />
    );
  }
  const items = navigation.items;
  const style = navbar ?? frame.navbar;
  // The links from md up, in one row that never wraps and scrolls sideways when they do not
  // fit. Phones open the same links from NavbarMenu instead. The menu itself scrolls: Radix
  // wraps the list in a div that keeps its full width.
  const links = (className: string, centered = false) =>
    items.length ? (
      <NavigationMenu
        viewport={false}
        aria-label={t('shell.ui.navigation', undefined, 'Main navigation')}
        className={cn('hidden min-w-0 justify-start overflow-x-auto md:flex', className)}
        {...(centered ? { 'data-shell-centered': '' } : {})}
      >
        <NavigationMenuList className="flex-nowrap justify-start gap-1">
          {items.map((item) => (
            <NavigationMenuItem key={item.key}>
              <Item item={item} active={navigation.isActive(item.href)} layout="navbar" />
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
      </NavigationMenu>
    ) : null;
  return (
    <>
      <AppBar
        // Centered, on phones: the links are in the drawer, so the bar's middle would be an empty
        // line of its own. It is hidden while those links are all it holds.
        className={
          style === 'centered'
            ? 'max-md:[&_div:has(>[data-shell-centered]:only-child)]:hidden'
            : undefined
        }
        left={
          <>
            {items.length ? <NavbarMenu items={items} isActive={navigation.isActive} /> : null}
            {brand}
            <PluginSlot name="shell.brand" />
            <PluginSlot name="shell.header.start" />
            {/* Inline: the links follow the brand. The zero width keeps them out of the bar's
                minimum start width, so they take the room left beside the brand and the end
                controls instead of pushing those to a new line. */}
            {style === 'inline' ? links('w-0 flex-1') : null}
          </>
        }
        center={
          <>
            {/* Centered: the links take the bar's middle, at most half its width from `lg`.
                Between `md` and `lg` the bar's middle is a line of its own under the brand. */}
            {style === 'centered' ? links('mx-auto w-fit max-w-full lg:max-w-[50vw]', true) : null}
            <PluginSlot name="shell.header.center" />
          </>
        }
        right={
          <>
            <ShellToolbar />
            <PluginSlot name="shell.header.end" />
            {end}
          </>
        }
        bottom={<PluginSlot name="shell.header.rows" />}
      />
      {/* Stacked: the links have a row of their own under the bar. */}
      {style === 'stacked' && items.length ? (
        <div
          data-shell-navigation-row=""
          className="hidden shrink-0 border-b-(length:--border-width) border-foreground/15 bg-card px-4 py-1 md:flex"
        >
          {links('max-w-full flex-1')}
        </div>
      ) : null}
    </>
  );
}

/** The content area: `SidebarInset` with the page width wrapper. */
function AppShellContent({ children, topBar }: AppShellContentProps) {
  const Surface = useContext(ShellContext).components.Surface ?? ShellSurface;
  const Footer = useContext(ShellContext).components.Footer ?? ShellFooter;
  return (
    // The inset keeps its margin away from the sidebar's side, wherever the sidebar is.
    <SidebarInset className="min-w-0 md:peer-data-[side=right]:peer-data-[variant=inset]:mr-0 md:peer-data-[side=right]:peer-data-[variant=inset]:ml-2 md:peer-data-[side=right]:peer-data-[variant=inset]:peer-data-[state=collapsed]:mr-2">
      {topBar}
      <Surface>{children}</Surface>
      <Footer />
    </SidebarInset>
  );
}

/**
 * The brand the app handed to `<AppShell brand>`, for a frame of its own (`layout.app`) to place
 * once. The `shell.brand` slot is a separate place: `AppShell.Sidebar`, the navbar
 * `AppShell.TopBar` and `AppShell.AuthLayout` render it; a frame without them renders
 * `<PluginSlot name="shell.brand" />` beside this part. A sign-in frame (`layout.auth`) shows the
 * slot alone: what an app hands in is often its organization switcher.
 */
function AppShellBrand() {
  return <>{useContext(ShellContext).brand}</>;
}
/**
 * What the app handed to `<AppShell account>`, usually the account menu, for a frame of its own
 * to place once. Shell's default frame shows it in the sidebar footer or at the end of the bar.
 */
function AppShellAccount() {
  return <>{useContext(ShellContext).account}</>;
}
/** What the app handed to `<AppShell header>`, for a frame with a header bar of its own. */
function AppShellHeader() {
  return <>{useContext(ShellContext).header}</>;
}
const handed = (node: ReactNode) => node != null && node !== false && node !== '';
/**
 * Which of `brand`, `account` and `header` the app handed to `<AppShell>`, for a frame of its
 * own that arranges its controls by them: a menu that exists only when it has something to hold,
 * a bar without an empty corner. `AppShell.Brand`, `.Account` and `.Header` render the nodes.
 */
export function useShellParts(): Readonly<Record<'brand' | 'account' | 'header', boolean>> {
  const { brand, account, header } = useContext(ShellContext);
  return useMemo(
    () => ({ brand: handed(brand), account: handed(account), header: handed(header) }),
    [brand, account, header],
  );
}

const layoutsOf = (runtime: BitaKitRuntime) =>
  (runtime.config.ui as { layouts?: NamedLayouts } | undefined)?.layouts;

/** Shell's default for each family it declares; other families fall back to the app frame. */
const defaultLayouts: Readonly<Record<string, ComponentType<{ children?: ReactNode }>>> = {
  auth: ShellAuthLayout,
  error: ShellErrorLayout,
  'full-page': ShellFullPage,
};

/**
 * The application frame. Renders the default parts in the layout the user chose, unless the
 * children compose `AppShell.Sidebar`, `AppShell.TopBar` or `AppShell.Content` themselves, or a
 * `layout.app` contribution replaces the frame. A replacement receives the page only; it shows
 * the app's `brand`, `account` and `header` with `AppShell.Brand`, `.Account` and `.Header`.
 * Plugin pages with `layout = 'blank'` render bare;
 * another family renders its `layout.<family>` contribution (`src/layouts/<family>.tsx` or a
 * plugin's `ui/layouts/...`) or Shell's default. Switching layouts keeps the page mounted.
 */
function AppShellRoot({
  children,
  navigationSlot,
  components = noComponents,
  brand,
  account,
  header,
  layout: family,
}: AppShellProps) {
  const { runtime } = useBitaKit();
  const parent = useContext(ShellContext);
  const page = useCurrentPage();
  const layout = useShellLayout();
  const resolved = useShellNavigationSlot(navigationSlot);
  // A replaced frame receives only the page, so what the app handed in travels in the scope.
  const scope = useMemo<ShellScope>(
    () => ({ navigationSlot: resolved, components, inLayout: false, brand, account, header }),
    [resolved, components, brand, account, header],
  );
  const replaced = useSlot('layout.app').items.length > 0;
  const name = family ?? (parent.inLayout ? undefined : page?.layout);
  if (name === 'blank') return <>{children}</>;
  // Hand-written configurations may still pass `ui.layouts`; discovery emits layout slots.
  const Named = name ? layoutsOf(runtime)?.[name] : undefined;
  if (Named)
    return (
      <ShellContext.Provider value={{ ...scope, inLayout: true }}>
        <Named>{children}</Named>
      </ShellContext.Provider>
    );
  if (name && name !== 'app') {
    if (!runtime.slots.has(`layout.${name}`))
      throw new Error(
        `AppShell: no layout family "${name}". Add src/layouts/${name}.tsx (or src/layouts/${name}/<variant>.tsx), or a plugin's ui/layouts/${name}.tsx; "app" and "blank" are always available.`,
      );
    const Default = defaultLayouts[name];
    return (
      <ShellContext.Provider value={{ ...scope, inLayout: true }}>
        <PluginSlot
          name={`layout.${name}`}
          fallback={
            Default ? (
              <Default>{children}</Default>
            ) : (
              <AppShellRoot
                {...{ navigationSlot, components, brand, account, header }}
                layout="app"
              >
                {children}
              </AppShellRoot>
            )
          }
        >
          {children}
        </PluginSlot>
      </ShellContext.Provider>
    );
  }
  const SidebarPart = components.Sidebar ?? AppShellSidebar;
  const TopBarPart = components.TopBar ?? AppShellTopBar;
  const ContentPart = components.Content ?? AppShellContent;
  const parts = new Set<unknown>([
    AppShellSidebar,
    AppShellTopBar,
    AppShellContent,
    SidebarPart,
    TopBarPart,
    ContentPart,
  ]);
  const composed = Children.toArray(children).some(
    (child) => isValidElement(child) && parts.has(child.type),
  );
  const navbar = layout === 'navbar';
  const topBar = (
    <TopBarPart
      navigationSlot={resolved}
      brand={brand}
      header={header}
      end={navbar ? account : undefined}
    />
  );
  const frame = composed ? (
    children
  ) : (
    <>
      {navbar ? topBar : <SidebarPart navigationSlot={resolved} header={brand} footer={account} />}
      <ContentPart topBar={navbar ? undefined : topBar}>{children}</ContentPart>
    </>
  );
  return (
    <ShellContext.Provider value={scope}>
      <TooltipProvider>
        <SidebarProvider
          data-shell-layout={replaced ? 'app' : layout}
          // A sidebar on the right stays first in the document, so the navigation is read first
          // and the page's inset can follow it: the row is reversed instead. The rule looks at
          // the sidebar itself, so it also holds for a frame that composes the parts.
          className={cn(
            'has-[>[data-slot=sidebar][data-side=right]]:flex-row-reverse',
            navbar && !replaced && 'flex-col',
          )}
        >
          {/* A layout.app contribution replaces the frame and can compose the AppShell parts. */}
          <PluginSlot name="layout.app" fallback={frame}>
            {children}
          </PluginSlot>
        </SidebarProvider>
      </TooltipProvider>
    </ShellContext.Provider>
  );
}

/**
 * The application frame with its parts: `AppShell.Sidebar`, `.TopBar`, `.Content`,
 * `.NavigationItem`, `.Toolbar` (the `shell.toolbar` Actions, for a frame with a bar of its own)
 * and `.Brand`, `.Account`, `.Header` for what the app handed in (`useShellParts()` says which),
 * plus `.AuthLayout`, `.ErrorLayout`, `.Picture` (a picture with its title and text, such as
 * `useShellAuthPicture()` for frames around sign-in pages) and `.PictureCaption` (that title and
 * text on frosted glass over a video or a picture of a frame's own; `glassSurface` marks a
 * control over one the same way).
 */
export const AppShell = Object.assign(AppShellRoot, {
  Sidebar: AppShellSidebar,
  TopBar: AppShellTopBar,
  Content: AppShellContent,
  Brand: AppShellBrand,
  Account: AppShellAccount,
  Header: AppShellHeader,
  Toolbar: ShellToolbar,
  Surface: ShellSurface,
  FullPage: ShellFullPage,
  AuthLayout: ShellAuthLayout,
  ErrorLayout: ShellErrorLayout,
  Picture: ShellPicture,
  PictureCaption: ShellPictureCaption,
  Footer: ShellFooter,
  HeaderRow: ShellHeaderRow,
  Drawer: ShellDrawer,
  NavigationItem,
  NavigationGroup: AppShellNavigationGroup,
});
