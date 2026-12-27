'use client';
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react';
import { HostLink as Link } from './link.js';
import ArrowLeft from 'reicon-react/icons/ArrowLeft';
import ArrowUpRight from 'reicon-react/icons/ArrowUpRight';
import Copy from 'reicon-react/icons/Copy';
import Download from 'reicon-react/icons/Download';
import Key from 'reicon-react/icons/Key';
import ListCheck from 'reicon-react/icons/ListCheck';
import More from 'reicon-react/icons/More';
import Plug from 'reicon-react/icons/Plug';
import PuzzlePiece from 'reicon-react/icons/PuzzlePiece';
import Sparkles from 'reicon-react/icons/Sparkles';
import TickCircle from 'reicon-react/icons/TickCircle';
import Trash from 'reicon-react/icons/Trash2';
import {
  Badge,
  Button,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@bitakit/ui/components';
import type {
  ItemCard as ItemCardData,
  ItemDetail as ItemDetailData,
  RequiredPlugin,
} from '../../catalog-views.js';
import {
  addedPermissions,
  copySkillsCommand,
  installSteps,
  chooseCommand,
  installWays,
  npmInstallCommand,
  setupCommand,
  starterCommand,
  type InstallWay,
} from '@bitakit/marketplace-format';
import { rangeText } from '../../range-text.js';
import { carouselRoom } from './carousel-room.js';
import { InstallBadge, shownInstall } from './install-badge.js';
import { ItemCard } from './item-card.js';
import { ItemTypeIcon } from './item-type.js';
import { Gallery, ItemIcon, itemPictures, itemVideos } from './media.js';
import { CodeBlock } from './code-block.js';
import { useCopy } from './copy.js';
import { MarkdownText } from './text.js';
import { TrustBadge } from './trust-badge.js';

export type ItemPageData = ItemDetailData & { readonly readme: string | null };

/** Items like the one on the page, for its last section: a title, the cards and a full list. */
export type RelatedItems = {
  /** The section's title, for example "More in Sign-in". */
  readonly title: string;
  /** The cards, in order; the page shows the first ten. */
  readonly items: readonly ItemCardData[];
  /** The whole list they come from, linked as "See all". */
  readonly href?: string;
};

/** The most related items the page shows: a short row to browse, with "See all" for the rest. */
const relatedLimit = 10;

/**
 * The page of one item version, laid out like an app store's: a head with the icon, the
 * publisher's trust and one main button at its right edge; a row of key facts; the videos and
 * pictures as a sideways row (no section without any); then the README, contents, requirements, a
 * package's permissions and an Information section with the remaining details (categories,
 * documentation, versions, checksum).
 *
 * The main button is one button that follows the app's install state (`item.install`): Install,
 * Update to the newer version, or Uninstall once the item is installed and current. A package's
 * button opens the steps (the npm command, then a build). An Instant item uses `install`, the
 * app's own button for all three states, when given (an app that serves the marketplace's
 * operations); otherwise Install explains how to install it from the product's app. A Starter's
 * Install shows the command that creates the app (`starterCommand`). The rarer actions sit in a
 * "…" menu at the button's left, shown only when it has an entry: `download` (the file), a
 * package's npm command and page, a starter's create command, and Uninstall while the main button
 * reads Update (for an Instant item the app's `uninstall` entry, a `DropdownMenuItem`). Versions
 * link to `<basePath>/<publisher>/<slug>?version=`; `filesBase` is where its files live (`''` on
 * the marketplace site, its address in an app); `listHref` is the list the item belongs to, so its
 * categories link there, filtered. `report` sits at the end of the Information section (the
 * marketplace's Report a problem). `related` adds a last section of items like this one: up to
 * ten cards in a row that scrolls sideways, linking to `<basePath>/<publisher>/<slug>`,
 * with "See all" when it has an `href`; without items there is no section. `more` adds the same
 * kind of row before it for the publisher's other items ("More from …"), and `publisherHref`, the
 * publisher's page, links the publisher's name in the head and in Information. Once the head has
 * scrolled away, a bar of frosted glass stays at the top of the screen with the way back, the
 * item's name and its main button. All props but `install`, `uninstall` and `report` are plain
 * data, so a server page can render it.
 */
export function ItemDetail({
  item,
  back,
  basePath = '',
  filesBase = '',
  listHref,
  download,
  install,
  uninstall,
  report,
  related,
  more,
  publisherHref,
}: {
  item: ItemPageData;
  back: { href: string; label: string };
  basePath?: string;
  filesBase?: string;
  listHref?: string;
  download?: string;
  install?: ReactNode;
  uninstall?: ReactNode;
  report?: ReactNode;
  related?: RelatedItems;
  more?: RelatedItems;
  publisherHref?: string;
}) {
  const page = `${basePath}/${item.id}`;
  const readme = item.readme && withoutTitle(item.readme, item.title);
  const pictures = itemPictures(item).length;
  const videos = itemVideos(item).length;
  const previews = [
    videos && (videos === 1 ? '1 video' : `${videos} videos`),
    pictures && (pictures === 1 ? '1 picture' : `${pictures} pictures`),
  ].filter(Boolean);
  const general = item.product.id === '*';
  const starter = item.kind.installWay === 'create';
  const head = useRef<HTMLElement>(null);
  const headGone = useScrolledAway(head, barSpace);
  return (
    <article className="flex flex-col gap-10">
      <ItemBar item={item} back={back} filesBase={filesBase} shown={headGone}>
        <InstallControl
          item={item}
          download={download}
          install={install}
          uninstall={uninstall}
          menu={false}
        />
      </ItemBar>
      <div className="flex flex-col gap-6">
        {/* On the text's edge: the icon's own padding (`data-icon`) would indent it. */}
        <Button
          asChild
          variant="link"
          className="self-start px-0 has-data-[icon=inline-start]:pl-0"
        >
          <Link href={back.href}>
            <ArrowLeft aria-hidden="true" data-icon="inline-start" />
            {back.label}
          </Link>
        </Button>
        <header ref={head} className="flex items-start gap-4 sm:gap-6">
          <ItemIcon item={item} base={filesBase} size="xl" />
          {/* Install shares the title's row at the right edge from sm, so the summary keeps the
              full width; on phones it follows the text. */}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6">
            <h1 className="flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">
              {item.title}
              <TrustBadge trust={item.trust} />
            </h1>
            <p className="text-base text-muted-foreground [overflow-wrap:anywhere] sm:col-span-2">
              {item.summary}
            </p>
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground sm:col-span-2">
              <span>
                <PublisherName item={item} href={publisherHref} /> · {item.kind.label}
                {/* A starter that connects to no product is an app of its own. */}
                {general && starter
                  ? ''
                  : ` for ${general ? 'every BitaKit app' : item.product.name}`}
              </span>
              <InstalledMark item={item} />
            </p>
            <div className="mt-2 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:self-center">
              <InstallControl
                item={item}
                download={download}
                install={install}
                uninstall={uninstall}
              />
            </div>
          </div>
        </header>
      </div>
      <Facts item={item} page={page} publisherHref={publisherHref} />
      {previews.length > 0 && (
        <Section
          title="Preview"
          action={<p className="text-sm text-muted-foreground">{previews.join(' · ')}</p>}
        >
          <Gallery item={item} base={filesBase} />
        </Section>
      )}
      {!!item.extensions?.length && (
        <Section title="Extensions">
          <Lines
            stacked
            lines={item.extensions.map(({ kind, runtime, files, generator }) => ({
              icon: PuzzlePiece,
              text: kind,
              summary: [
                runtime,
                files ? `${files} contribution file${files === 1 ? '' : 's'}` : '',
                generator
                  ? `${generator.description} · npx bitakit add ${generator.command} <plugin>/<name>`
                  : '',
              ]
                .filter(Boolean)
                .join(' · '),
            }))}
          />
        </Section>
      )}
      {!!item.skills?.length && (
        <Section title="Agent skills">
          <Lines
            lines={item.skills.map((skill) => ({
              icon: Sparkles,
              text: skill.name,
              summary: skill.description,
            }))}
            stacked
          />
        </Section>
      )}
      <Section title="About">
        {readme ? (
          <MarkdownText
            size="base"
            files={{
              base: filesBase,
              item,
              names: [...(item.files.cover ? [item.files.cover] : []), ...item.files.images],
            }}
          >
            {readme}
          </MarkdownText>
        ) : (
          <p className="text-muted-foreground">{item.summary}</p>
        )}
      </Section>
      {item.contains.length > 0 && (
        <Section title="What's inside">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {item.contains.map((entry) => (
              <div key={entry.id} className="flex flex-col gap-1">
                <dt className="text-sm text-muted-foreground">{entry.label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{entry.count}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
      <Requirements item={item} />
      <Permissions item={item} />
      <Section title="Information">
        <Information item={item} page={page} listHref={listHref} publisherHref={publisherHref} />
        {report}
      </Section>
      {more && (
        <RelatedRow row={more} basePath={basePath} filesBase={filesBase} label="More from" />
      )}
      {related && <RelatedRow row={related} basePath={basePath} filesBase={filesBase} />}
    </article>
  );
}

/**
 * A last section of item cards: up to ten in a row that scrolls sideways, linking to
 * `<basePath>/<publisher>/<slug>`, with "See all" when the row has an `href`. Nothing without cards.
 */
function RelatedRow({
  row,
  basePath,
  filesBase,
  label = 'Items',
}: {
  row: RelatedItems;
  basePath: string;
  filesBase: string;
  label?: string;
}) {
  const shown = row.items.slice(0, relatedLimit);
  if (!shown.length) return null;
  return (
    <Section
      title={row.title}
      action={
        row.href ? (
          <Button asChild variant="link" className="px-0">
            <Link href={row.href}>See all</Link>
          </Button>
        ) : undefined
      }
    >
      {/* Like `ItemGrid`, the row's own width decides how many cards fit (one, two from
          32rem, three from 56rem), never the screen's: beside a sidebar a laptop screen has
          room for two. */}
      <Carousel
        opts={{ align: 'start' }}
        aria-label={label}
        className={`@container ${carouselRoom.root}`}
      >
        <CarouselContent className={carouselRoom.content}>
          {shown.map((entry) => (
            <CarouselItem
              key={entry.id}
              className={`grid basis-[85%] @lg:basis-[46%] @4xl:basis-[31%] ${carouselRoom.item}`}
            >
              <ItemCard item={entry} href={`${basePath}/${entry.id}`} filesBase={filesBase} />
            </CarouselItem>
          ))}
        </CarouselContent>
        {shown.length > 1 && (
          <>
            <CarouselPrevious className={carouselRoom.previous} />
            <CarouselNext className={carouselRoom.next} />
          </>
        )}
      </Carousel>
    </Section>
  );
}

/** The room the bar takes at the top of the screen: its offset, its height and a little air. */
const barSpace = 80;

/**
 * Whether `target` has scrolled up out of view: past the top of the screen, less `inset` pixels
 * for what covers it there. False while it is in view or below it, and where the browser cannot
 * tell (no IntersectionObserver, as on the server).
 */
function useScrolledAway(target: RefObject<Element | null>, inset: number) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setAway(!entry.isIntersecting && entry.boundingClientRect.top < inset);
      },
      { rootMargin: `-${inset}px 0px 0px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [target, inset]);
  return away;
}

/**
 * The bar at the top of the screen while the page's head is out of view (`shown`): back to the
 * list, the item's icon, name and publisher, and the main button (`children`). It floats over the
 * page as frosted glass in the theme's own colors and takes no room in it; hidden, it is inert, so
 * it is neither read nor reached with the keyboard.
 */
function ItemBar({
  item,
  back,
  filesBase,
  shown,
  children,
}: {
  item: ItemPageData;
  back: { href: string; label: string };
  filesBase: string;
  shown: boolean;
  children: ReactNode;
}) {
  return (
    // Sticky from the article's top with no height of its own; -mb-10 gives back the article's gap.
    <div className="sticky top-3 z-30 -mb-10 h-0">
      <div
        data-shown={shown}
        inert={!shown}
        className="flex items-center gap-3 rounded-card bg-background/95 p-2 shadow-lg ring-(length:--border-width) ring-foreground/10 transition-[opacity,translate] duration-[var(--theme-motion-duration,150ms)] supports-backdrop-filter:bg-background/70 supports-backdrop-filter:backdrop-blur-xl supports-backdrop-filter:backdrop-saturate-150 motion-reduce:transition-none data-[shown=false]:pointer-events-none data-[shown=false]:-translate-y-2 data-[shown=false]:opacity-0"
      >
        <Button asChild variant="ghost" size="icon">
          <Link href={back.href} aria-label={back.label}>
            <ArrowLeft aria-hidden="true" />
          </Link>
        </Button>
        <ItemIcon item={item} base={filesBase} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{item.title}</span>
          <span className="truncate text-xs text-muted-foreground">
            {item.publisher} · {item.kind.label}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** One titled section of the page; every section has the same heading and spacing. */
function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What a steps dialog explains: installing, updating or removing a package (or an Instant item). */
type StepsKind = 'install' | 'update' | 'uninstall';

/** Beside the publisher line: that this app has the item, and which version when a newer one exists. */
function InstalledMark({ item }: { item: ItemPageData }) {
  const state = shownInstall(item);
  if (state?.state !== 'installed' && state?.state !== 'update') return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1 font-medium text-success-foreground">
        <TickCircle aria-hidden="true" className="size-4" />
        {state.installed ? `${state.installed} installed` : 'Installed'}
      </span>
    </>
  );
}

/**
 * The main button (Install, Update or Uninstall, by the install state) at the right edge and, at
 * its left, a "…" menu with the rarer actions: the item's file, a package's npm command and page,
 * and Uninstall while the main button reads Update. Without anything for the menu, or with `menu`
 * false (the bar at the top of the screen), only the button.
 */
function InstallControl({
  item,
  download,
  install,
  uninstall,
  menu = true,
}: {
  item: ItemPageData;
  download?: string;
  install?: ReactNode;
  uninstall?: ReactNode;
  menu?: boolean;
}) {
  // The dialog keeps its last kind while it closes, so its text does not change on the way out.
  const [steps, setSteps] = useState<{ kind: StepsKind; open: boolean }>({
    kind: 'install',
    open: false,
  });
  const show = (kind: StepsKind) => setSteps({ kind, open: true });
  const npm = item.artifact.type === 'npm' ? item.artifact : undefined;
  const create = item.kind.installWay === 'create' ? starterCommand(item) : undefined;
  const state = shownInstall(item);
  // Uninstall is the main button of an installed item; beside Update it moves into the menu.
  const removal =
    state?.state === 'update' && state.removable ? (
      npm ? (
        <DropdownMenuItem variant="destructive" onSelect={() => show('uninstall')}>
          <Trash aria-hidden="true" />
          Uninstall
        </DropdownMenuItem>
      ) : (
        uninstall
      )
    ) : undefined;
  const main =
    !menu && (state?.state === 'unavailable' || state?.state === 'needs') ? (
      <InstallBadge state={state} />
    ) : item.kind.installWay === 'in-app' && install ? (
      install
    ) : npm && state?.state === 'installed' ? (
      <Button variant="outline" onClick={() => show('uninstall')}>
        <Trash aria-hidden="true" data-icon="inline-start" />
        Uninstall
      </Button>
    ) : npm && state?.state === 'update' ? (
      <Button onClick={() => show('update')}>
        <ItemTypeIcon installWay={item.kind.installWay} data-icon="inline-start" />
        Update to {npm.version}
      </Button>
    ) : (
      <Button onClick={() => show('install')}>
        <ItemTypeIcon installWay={item.kind.installWay} data-icon="inline-start" />
        {create ? 'Create app' : 'Install'}
      </Button>
    );
  const dialog = (
    <StepsDialog
      item={item}
      kind={steps.kind}
      open={steps.open}
      onClose={() => setSteps((current) => ({ ...current, open: false }))}
    />
  );
  if (!menu || (!download && !npm && !create && !removal))
    return (
      <>
        {main}
        {dialog}
      </>
    );
  return (
    <>
      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="More options">
              <More aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {download && (
              <DropdownMenuItem asChild>
                <a href={download} download>
                  <Download aria-hidden="true" />
                  Download file
                </a>
              </DropdownMenuItem>
            )}
            {npm && <CopyCommandItem command={npmInstallCommand(npm)} />}
            {create && <CopyCommandItem command={create} label="Copy create command" />}
            {npm && (
              <DropdownMenuItem asChild>
                <a href={npmPage(npm)} target="_blank" rel="noopener noreferrer">
                  <ArrowUpRight aria-hidden="true" />
                  View on npm
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </DropdownMenuItem>
            )}
            {removal && (download || npm || create) && <DropdownMenuSeparator />}
            {removal}
          </DropdownMenuContent>
        </DropdownMenu>
        {main}
      </div>
      {dialog}
    </>
  );
}

type NpmArtifact = { name: string; version: string };
const npmPage = ({ name, version }: NpmArtifact) =>
  `https://www.npmjs.com/package/${name}/v/${encodeURIComponent(version)}`;

/** The menu's copy entry; it stays open and says "Copied" once the command is copied. */
function CopyCommandItem({
  command,
  label = 'Copy install command',
}: {
  command: string;
  label?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <DropdownMenuItem
      onSelect={(event) => {
        event.preventDefault();
        void copy(command);
      }}
    >
      {copied ? <TickCircle aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </DropdownMenuItem>
  );
}

/** One step of the dialog: what to do, a line that explains it, and a command to copy. */
type Step = {
  title: ReactNode;
  text?: ReactNode;
  command?: { text: string; label: string };
};

/**
 * Steps as a vertical stepper: a numbered circle per step on a line that joins them, the step's
 * title and text beside it, and its command as a terminal block to copy, highlighted.
 */
function Stepper({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="flex min-w-0 flex-col">
      {steps.map((step, index) => (
        <li key={index} className="relative flex min-w-0 gap-4 pb-6 last:pb-0">
          {index < steps.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute start-3.5 top-9 bottom-2 w-px bg-muted-foreground/30"
            />
          )}
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-semibold tabular-nums"
          >
            {index + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
            <p className="text-sm font-medium">{step.title}</p>
            {step.text && <div className="text-sm text-muted-foreground">{step.text}</div>}
            {step.command && (
              <div className="mt-1.5">
                <CodeBlock
                  code={step.command.text}
                  language="shell"
                  label="Terminal"
                  copyLabel={step.command.label}
                />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * The steps where this page cannot act by itself, as a dialog with a vertical stepper. A package
 * is added to the app's code and set up with `setupCommand`, updated or removed, then the app is
 * built; its added permissions are granted to (or taken from) the app's roles, and one that fills
 * replaceable parts of the app (a frame, a sign-in frame, screens) is chosen for them with
 * `chooseCommand`. An Instant item installs from the Marketplace page of the product's app,
 * without a build. A starter is created on a developer's computer with one command.
 */
function StepsDialog({
  item,
  kind,
  open,
  onClose,
}: {
  item: ItemPageData;
  kind: StepsKind;
  open: boolean;
  onClose: () => void;
}) {
  const npm = item.artifact.type === 'npm' ? item.artifact : undefined;
  const product = item.product.id === '*' ? 'your BitaKit app' : item.product.name;
  const permissions = addedPermissions(item);
  // A shell, a sign-in style or a set: the parts of the app it fills are chosen with one command.
  const choose = chooseCommand(item);
  const setUp = kind === 'install' ? setupCommand(item) : undefined;
  const variants = choose !== undefined && item.contains.some((entry) => entry.count > 1);
  const create = item.kind.installWay === 'create' ? starterCommand(item) : undefined;
  const texts = {
    install: {
      title: `Install ${item.title}`,
      description: "A package adds code to your app, so it's installed with a build.",
      command: 'Add it to your app',
      permissions: 'Check who may use it',
      permissionsText:
        "The owner and admin roles start with these permissions. Change it in your app's",
    },
    update: {
      title: `Update ${item.title}`,
      description: "An update changes your app's code, so it comes with a build.",
      command: 'Update it in your app',
      permissions: 'Grant the permissions it adds',
      permissionsText: "Add them to the roles that should have them, in your app's",
    },
    uninstall: {
      title: `Uninstall ${item.title}`,
      description: "A package's code is part of your app, so it's removed with a build.",
      command: 'Remove it from your app',
      permissions: 'Take its permissions back',
      permissionsText: "Remove them from the roles in your app's",
    },
  }[kind];
  const inTerminal = "In a terminal, in your app's folder:";
  const steps: Step[] = create
    ? [
        {
          title: 'Create your app',
          text: 'In a terminal, in the folder where you keep your projects:',
          command: { text: create, label: 'Copy the command' },
        },
        { title: 'Answer its questions', text: 'They fill in the settings the app needs.' },
        { title: 'Start the app', text: 'With the command it prints at the end.' },
      ]
    : npm
      ? [
          ...(kind !== 'uninstall' && item.needs.plugins.length
            ? [
                {
                  title: 'Install the required plugins first',
                  text: item.needs.plugins.map((plugin) => plugin.name ?? plugin.id).join(', '),
                },
              ]
            : []),
          {
            title: texts.command,
            text: inTerminal,
            command: {
              text: kind === 'uninstall' ? `npm uninstall ${npm.name}` : npmInstallCommand(npm),
              label: 'Copy the command',
            },
          },
          ...(setUp
            ? [
                {
                  title: 'Write what it needs into your app',
                  text: 'It publishes its operations, grants its permissions and adds its files. What you have stays as it is.',
                  command: { text: setUp, label: 'Copy the command that sets it up' },
                },
              ]
            : []),
          ...(kind !== 'uninstall'
            ? item.needs.setup.map((text) => ({ title: 'Set up the plugin', text }))
            : []),
          ...(permissions.length
            ? [
                {
                  title: texts.permissions,
                  text: (
                    <>
                      {texts.permissionsText}{' '}
                      <code className="font-mono text-foreground">roles.ts</code>:
                      <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {permissions.map((permission) => (
                          <li
                            key={permission}
                            className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
                          >
                            {permission}
                          </li>
                        ))}
                      </ul>
                    </>
                  ),
                },
              ]
            : []),
          ...(choose && kind === 'install'
            ? [
                {
                  title: 'Choose it for your app',
                  text: variants
                    ? 'Where it offers several variants, the command names them.'
                    : 'It takes the place of the part it fills.',
                  command: { text: choose, label: 'Copy the command that chooses it' },
                },
              ]
            : []),
          ...(choose && kind === 'uninstall'
            ? [
                {
                  title: 'Remove it from your choices',
                  text: (
                    <>
                      Remove its entries from{' '}
                      <code className="font-mono text-foreground">choose</code> in your app&apos;s{' '}
                      <code className="font-mono text-foreground">bitakit.config.ts</code>.
                    </>
                  ),
                },
              ]
            : []),
          ...(kind !== 'uninstall' && item.contains.some(({ id }) => id === 'skills')
            ? [
                {
                  title: 'Copy agent skills into your project',
                  command: { text: copySkillsCommand, label: 'Copy the command' },
                },
              ]
            : []),
          { title: 'Build and deploy your app', text: 'The change is live with your next deploy.' },
        ]
      : installSteps(item).steps.map((title) => ({ title }));
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="gap-6 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {create ? `Start from ${item.title}` : npm ? texts.title : `Install ${item.title}`}
          </DialogTitle>
          <DialogDescription>
            {create
              ? 'A starter is a complete app. One command creates it on your computer, and you continue in your own code.'
              : npm
                ? texts.description
                : `An Instant item installs while ${product} runs, no build needed.`}
          </DialogDescription>
        </DialogHeader>
        <Stepper steps={steps} />
        <DialogFooter>
          <DialogClose asChild>
            <Button>Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Fact = { label: string; value: ReactNode; caption: ReactNode; icon?: ReactNode };

/** What an item's type means for getting it, in three words. */
const typeCaptions: Record<InstallWay, string> = {
  build: 'Needs a build',
  'in-app': 'No build needed',
  create: 'A new app',
};

/**
 * The key facts as one row of six from xl, two rows of three below it. Lines run only between
 * facts and between the two rows, never around the outside.
 */
function Facts({
  item,
  page,
  publisherHref,
}: {
  item: ItemPageData;
  page: string;
  publisherHref?: string;
}) {
  const general = item.product.id === '*';
  const starter = item.kind.installWay === 'create';
  const parts = item.contains.reduce((total, entry) => total + entry.count, 0);
  const facts: Fact[] = [
    {
      label: 'Type',
      value: installWays[item.kind.installWay].label,
      icon: <ItemTypeIcon installWay={item.kind.installWay} className="size-4 sm:size-5" />,
      caption: typeCaptions[item.kind.installWay],
    },
    { label: 'Kind', value: item.kind.label, caption: kindOwner(item) },
    {
      label: 'Version',
      value: item.version,
      caption:
        item.version === item.latest ? (
          'Latest'
        ) : (
          <Link href={page} className="underline underline-offset-4">
            {item.latest} is the latest
          </Link>
        ),
    },
    {
      label: 'Works with',
      value: general ? (starter ? 'On its own' : 'Any app') : item.product.name,
      caption: general ? (
        starter ? (
          'A complete app'
        ) : (
          'Every BitaKit app'
        )
      ) : (
        <span title={item.product.range}>{rangeText(item.product.range)}</span>
      ),
    },
    parts > 0
      ? { label: 'Contains', value: parts, caption: parts === 1 ? 'part' : 'parts' }
      : {
          label: 'Versions',
          value: item.versions.length,
          caption: item.versions.length === 1 ? 'version' : 'versions',
        },
    {
      label: 'Publisher',
      value: <PublisherName item={item} href={publisherHref} />,
      caption: item.trust === 'official' ? 'Official' : 'Community',
    },
  ];
  return (
    <dl className="grid grid-cols-3 xl:grid-cols-6">
      {facts.map(({ label, value, icon, caption }, index) => (
        <div
          key={label}
          className={[
            'flex min-w-0 flex-col items-center gap-1 px-2 py-4 text-center sm:px-4 xl:py-1',
            index % 3 ? 'border-l' : index === 3 ? 'xl:border-l' : '',
            index < 3 ? 'border-b xl:border-b-0' : '',
          ].join(' ')}
        >
          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {label}
          </dt>
          <dd className="flex max-w-full min-w-0 items-center gap-1.5 text-base font-semibold sm:text-lg">
            {icon}
            <span className="truncate">{value}</span>
          </dd>
          <dd className="max-w-full truncate text-xs text-muted-foreground">{caption}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Who a kind belongs to, from its id's prefix: the item's product, BitaKit or that prefix. */
function kindOwner(item: ItemPageData) {
  const owner = item.kind.id.split('.')[0]!;
  if (owner === item.product.id) return item.product.name;
  return owner === 'bitakit' ? 'BitaKit' : owner;
}

/** The remaining details as label and value pairs in columns. */
function Information({
  item,
  page,
  listHref,
  publisherHref,
}: {
  item: ItemPageData;
  page: string;
  listHref?: string;
  publisherHref?: string;
}) {
  const type = installWays[item.kind.installWay];
  const installed = installedText(item);
  const general = item.product.id === '*';
  const range = general ? undefined : rangeText(item.product.range);
  return (
    <dl className="grid gap-x-8 gap-y-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <Pair label="Publisher">
        <PublisherName item={item} href={publisherHref} /> ·{' '}
        {item.trust === 'official' ? 'Official' : 'Community'}
      </Pair>
      <Pair label="Type">
        {type.label}
        <span className="block text-muted-foreground">{type.description}</span>
      </Pair>
      <Pair label="Kind">{item.kind.label}</Pair>
      <Pair label="Works with">
        {general
          ? item.kind.installWay === 'create'
            ? 'On its own: a complete app'
            : 'Every BitaKit app'
          : item.product.name}
        {range && (
          <span className="text-muted-foreground" title={item.product.range}>
            {' '}
            {range}
          </span>
        )}
      </Pair>
      {installed && <Pair label={installed.label}>{installed.text}</Pair>}
      {item.artifact.type === 'npm' ? (
        <Pair label="npm package">
          <a
            href={npmPage(item.artifact)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1 underline underline-offset-4"
          >
            <span className="truncate">{item.artifact.name}</span>
            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Pair>
      ) : (
        <>
          <Pair label="Download">
            {item.artifact.path}
            <span className="block text-muted-foreground">{item.artifact.format}</span>
          </Pair>
          <Pair label="SHA-256">
            <span
              className="block truncate font-mono text-xs leading-5"
              title={item.artifact.sha256}
            >
              {item.artifact.sha256}
            </span>
          </Pair>
        </>
      )}
      {item.categories.length > 0 && (
        <Pair label="Categories">
          <span className="flex flex-wrap gap-1.5">
            {item.categories.map((category) =>
              listHref ? (
                <Badge key={category.id} asChild variant="secondary">
                  <Link href={`${listHref}?category=${encodeURIComponent(category.id)}`}>
                    {category.label}
                  </Link>
                </Badge>
              ) : (
                <Badge key={category.id} variant="secondary">
                  {category.label}
                </Badge>
              ),
            )}
          </span>
        </Pair>
      )}
      {item.docs && (
        <Pair label="Documentation">
          <a
            href={item.docs}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1 underline underline-offset-4"
          >
            <span className="truncate">{new URL(item.docs).host}</span>
            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Pair>
      )}
      {item.versions.length > 1 && (
        <Pair label="Versions">
          <span className="flex flex-wrap gap-1.5">
            {item.versions.map((version) => (
              <Badge
                key={version}
                asChild
                variant={version === item.version ? 'default' : 'secondary'}
              >
                <Link
                  href={version === item.latest ? page : `${page}?version=${version}`}
                  aria-current={version === item.version ? 'page' : undefined}
                >
                  {version}
                </Link>
              </Badge>
            ))}
          </span>
        </Pair>
      )}
    </dl>
  );
}

function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** This app's install state in words, when it has one worth a row. */
function installedText(item: ItemPageData) {
  const state = shownInstall(item);
  if (state?.state === 'installed')
    return { label: 'Installed', text: state.installed ?? item.version };
  if (state?.state === 'update')
    return { label: 'Installed', text: `${state.installed}, ${item.version} is newer` };
  if (state?.state === 'unavailable') return { label: 'Install', text: state.reason };
  return undefined;
}

/** Every tile shows an icon or the number of an ordered setup step. */
type Line = (
  | { icon: ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>; mark?: never }
  | { mark: string; icon?: never }
) & {
  text: string;
  note?: string;
  summary?: string;
  href?: string;
};

/**
 * What must be there first (the plugins it needs, what this app still misses), the setup steps in
 * their order, then the plugins it adds to. Sentences read as one column; short names sit in a grid.
 */
function Requirements({ item }: { item: ItemPageData }) {
  const state = shownInstall(item);
  const needs: Line[] = [
    ...item.needs.plugins.map(pluginLine),
    ...(state?.state === 'needs'
      ? state.reasons.map((reason) => ({ icon: ListCheck, text: reason }))
      : []),
  ];
  const setup = item.needs.setup;
  const steps: Line[] = setup.map((step, index) =>
    setup.length > 1 ? { mark: String(index + 1), text: step } : { icon: ListCheck, text: step },
  );
  const adds: Line[] = item.extends.map((plugin) => ({ icon: PuzzlePiece, text: plugin }));
  return (
    <>
      {needs.length > 0 && (
        <Section title="Requirements">
          <Lines lines={needs} stacked />
        </Section>
      )}
      {steps.length > 0 && (
        <Section title="Setup">
          <Lines lines={steps} stacked ordered={steps.length > 1} />
        </Section>
      )}
      {adds.length > 0 && (
        <Section title="Adds to">
          <Lines lines={adds} />
        </Section>
      )}
    </>
  );
}

/**
 * A package's permissions as the marketplace read them from its build: one line per resource with
 * what it adds (for the app's roles) and what its operations check of the caller. Nothing shows
 * without a record; a package with none says so.
 */
function Permissions({ item }: { item: ItemPageData }) {
  const { permissions } = item;
  if (!permissions) return null;
  const resources = [
    ...new Set([...Object.keys(permissions.adds), ...Object.keys(permissions.checks)]),
  ].sort();
  const lines: Line[] = resources.map((resource) => {
    const added = permissions.adds[resource];
    const checked = permissions.checks[resource];
    return {
      icon: Key,
      text: resource,
      summary: [added && `Adds ${added.join(', ')}`, checked && `Checks ${checked.join(', ')}`]
        .filter(Boolean)
        .join(' · '),
    };
  });
  return (
    <Section title="Permissions">
      {lines.length ? (
        <div className="flex flex-col gap-6">
          <p className="text-sm text-muted-foreground">
            Read from the package's build. Its operations check these permissions of the person
            calling them; grant the ones it adds to roles in your app.
          </p>
          <Lines lines={lines} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">It adds and checks no permissions.</p>
      )}
    </Section>
  );
}

/** A required plugin as a line: its product's name for it, linked to its docs, else its id. */
function pluginLine(plugin: RequiredPlugin): Line {
  return {
    icon: Plug,
    text: plugin.name ?? plugin.id,
    ...(plugin.range && plugin.range !== '*' ? { note: rangeText(plugin.range) } : {}),
    ...(plugin.summary ? { summary: plugin.summary } : {}),
    ...(plugin.docs ? { href: plugin.docs } : {}),
  };
}

/**
 * Lines with a tile each. `stacked` uses the full column for sentences;
 * otherwise a grid of short names. `ordered`: the lines are steps.
 */
function Lines({
  lines,
  stacked,
  ordered,
}: {
  lines: Line[];
  stacked?: boolean;
  ordered?: boolean;
}) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List
      className={
        stacked
          ? 'flex flex-col gap-3 [overflow-wrap:anywhere]'
          : 'grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-8 gap-y-6'
      }
    >
      {lines.map(({ icon: Icon, mark, text, note, summary, href }) => (
        <li key={text} className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-sm font-medium text-muted-foreground"
          >
            {Icon ? <Icon aria-hidden="true" className="size-5" /> : mark}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 text-sm">
            <span className="font-medium">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                >
                  {text}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                text
              )}
              {note && <span className="font-normal text-muted-foreground"> {note}</span>}
            </span>
            {summary && <span className="text-muted-foreground">{summary}</span>}
          </span>
        </li>
      ))}
    </List>
  );
}

/** The README without its first heading when that only repeats the item's title. */
function withoutTitle(readme: string, title: string) {
  const match = /^\s*#\s+(.+?)\s*#*\s*(?:\r?\n|$)/.exec(readme);
  return match && match[1]!.trim().toLowerCase() === title.trim().toLowerCase()
    ? readme.slice(match[0].length)
    : readme;
}

/** The publisher's id, a link to its page when the host names one. */
function PublisherName({ item, href }: { item: ItemPageData; href?: string }) {
  return href ? (
    <Link href={href} className="font-medium text-foreground underline-offset-4 hover:underline">
      {item.publisher}
    </Link>
  ) : (
    <>{item.publisher}</>
  );
}
