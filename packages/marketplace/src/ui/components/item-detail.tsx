'use client';
import type { ComponentType, ReactNode } from 'react';
import { HostLink as Link } from './link.js';
import ArrowLeft from 'reicon-react/icons/ArrowLeft';
import ArrowUpRight from 'reicon-react/icons/ArrowUpRight';
import Book from 'reicon-react/icons/Book';
import Download from 'reicon-react/icons/Download';
import ListCheck from 'reicon-react/icons/ListCheck';
import Plug from 'reicon-react/icons/Plug';
import PuzzlePiece from 'reicon-react/icons/PuzzlePiece';
import { Badge, Button, PageHeader } from '@bitakit/ui/components';
import type { ItemDetail as ItemDetailData, RequiredPlugin } from '../../catalog-views.js';
import { installWays } from '../../install-ways.js';
import { rangeText } from '../../range-text.js';
import { InstallBadge, shownInstall } from './install-badge.js';
import { ItemTypeIcon } from './item-type.js';
import { Gallery, ItemIcon } from './media.js';
import { MarkdownText } from './text.js';
import { TrustBadge } from './trust-badge.js';

export type ItemPageData = ItemDetailData & { readonly readme: string | null };

/**
 * The page of one item version: its head with the publisher's trust, the documentation link and the
 * main action, its pictures, README and contents, and beside them plain sections for its details,
 * categories, requirements and versions. Required plugins the product names link to their docs. Versions
 * link to `<basePath>/<publisher>/<slug>?version=`. `filesBase` is where its files live (`''` on
 * the marketplace site, its address in an app). `download` offers the file artifact; `install` is
 * an app's install control, shown beside it. `listHref` is the list the item belongs to: its
 * categories link there, filtered. All props but `install` are plain data, so a server page can
 * render it.
 */
export function ItemDetail({
  item,
  back,
  basePath = '',
  filesBase = '',
  listHref,
  download,
  install,
}: {
  item: ItemPageData;
  back: { href: string; label: string };
  basePath?: string;
  filesBase?: string;
  listHref?: string;
  download?: string;
  install?: ReactNode;
}) {
  const page = `${basePath}/${item.id}`;
  const readme = item.readme && withoutTitle(item.readme, item.title);
  return (
    <article className="flex flex-col gap-8">
      <PageHeader
        before={
          <Button asChild variant="link" className="px-0">
            <Link href={back.href}>
              <ArrowLeft aria-hidden="true" data-icon="inline-start" />
              {back.label}
            </Link>
          </Button>
        }
        title={
          <>
            <ItemIcon item={item} base={filesBase} size="lg" />
            {item.title}
            <TrustBadge trust={item.trust} />
          </>
        }
        subtitle={<p className="max-w-2xl text-base">{item.summary}</p>}
        trailing={
          <>
            <InstallBadge state={shownInstall(item)} />
            {item.artifact.type === 'npm' && (
              <code className="rounded-lg bg-muted px-3 py-2 font-mono text-xs">
                npm install {item.artifact.name}@{item.artifact.version}
              </code>
            )}
            {item.docs && (
              <Button asChild variant="outline">
                <a href={item.docs} target="_blank" rel="noopener noreferrer">
                  <Book aria-hidden="true" data-icon="inline-start" />
                  Documentation
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Button>
            )}
            {download && (
              <Button asChild variant={install ? 'outline' : 'default'}>
                <a href={download} download>
                  <Download aria-hidden="true" data-icon="inline-start" />
                  Download
                </a>
              </Button>
            )}
            {install}
          </>
        }
      />
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <Gallery item={item} base={filesBase} />
          <section aria-labelledby="item-overview" className="flex flex-col gap-4">
            <h2 id="item-overview" className="text-xl font-semibold tracking-tight">
              Overview
            </h2>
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
          </section>
          {item.contains.length > 0 && (
            <section aria-labelledby="item-contents" className="flex flex-col gap-4">
              <h2 id="item-contents" className="text-xl font-semibold tracking-tight">
                What&apos;s inside
              </h2>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {item.contains.map((entry) => (
                  <div key={entry.id} className="flex flex-col gap-1">
                    <dt className="text-sm text-muted-foreground">{entry.label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{entry.count}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        <aside aria-label="About this item" className="flex flex-col gap-8">
          <Section title="About">
            <About item={item} page={page} />
          </Section>
          {item.categories.length > 0 && (
            <Section title="Categories">
              <div className="flex flex-wrap gap-1.5">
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
              </div>
            </Section>
          )}
          <Requirements item={item} />
          {item.versions.length > 1 && (
            <Section title="Versions">
              <div className="flex flex-wrap gap-1.5">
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
              </div>
            </Section>
          )}
        </aside>
      </div>
    </article>
  );
}

/** One titled section of the side column. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The item's facts as label and value rows. */
function About({ item, page }: { item: ItemPageData; page: string }) {
  const type = installWays[item.kind.installWay];
  const installed = installedText(item);
  const general = item.product.id === '*';
  const range = general ? undefined : rangeText(item.product.range);
  return (
    <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
      <Row label="Type">
        <span className="flex items-center gap-1.5">
          <ItemTypeIcon installWay={item.kind.installWay} className="size-4 shrink-0" />
          {type.label}
        </span>
        <span className="block text-muted-foreground">{type.description}</span>
      </Row>
      <Row label="Kind">{item.kind.label}</Row>
      <Row label="Version">
        {item.version}
        {item.version === item.latest ? (
          <span className="text-muted-foreground"> · latest</span>
        ) : (
          <>
            <span className="text-muted-foreground"> · </span>
            <Link href={page} className="underline underline-offset-4">
              {item.latest} is the latest
            </Link>
          </>
        )}
      </Row>
      <Row label="Works with">
        {general ? 'Every BitaKit app' : item.product.name}
        {range && (
          <span className="text-muted-foreground" title={item.product.range}>
            {' '}
            {range}
          </span>
        )}
      </Row>
      <Row label="Publisher">{item.publisher}</Row>
      {installed && <Row label={installed.label}>{installed.text}</Row>}
      {item.artifact.type === 'file' && (
        <Row label="SHA-256">
          <span
            className="block truncate font-mono text-xs leading-5 text-muted-foreground"
            title={item.artifact.sha256}
          >
            {item.artifact.sha256}
          </span>
        </Row>
      )}
    </dl>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** This app's install state in words, when it has one worth a row. */
function installedText(item: ItemPageData) {
  const state = shownInstall(item);
  if (state?.state === 'installed') return { label: 'Installed', text: item.version };
  if (state?.state === 'update')
    return { label: 'Installed', text: `${state.installed}, ${item.version} is newer` };
  if (state?.state === 'unavailable') return { label: 'Install', text: state.reason };
  return undefined;
}

/** What must be there first: plugins it needs and setup steps, then the plugins it adds to. */
function Requirements({ item }: { item: ItemPageData }) {
  const state = shownInstall(item);
  const needs: Line[] = [
    ...item.needs.plugins.map(pluginLine),
    ...item.needs.setup.map((step) => ({ icon: ListCheck, text: step })),
    ...(state?.state === 'needs'
      ? state.reasons.map((reason) => ({ icon: ListCheck, text: reason }))
      : []),
  ];
  const adds: Line[] = item.extends.map((plugin) => ({ icon: PuzzlePiece, text: plugin }));
  return (
    <>
      {needs.length > 0 && (
        <Section title="Requirements">
          <Lines lines={needs} />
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

type Line = {
  icon: ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>;
  text: string;
  note?: string;
  summary?: string;
  href?: string;
};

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

function Lines({ lines }: { lines: Line[] }) {
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {lines.map(({ icon: Icon, text, note, summary, href }) => (
        <li key={text} className="flex items-start gap-2">
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span>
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
              {note && <span className="text-muted-foreground"> {note}</span>}
            </span>
            {summary && <span className="text-muted-foreground">{summary}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The README without its first heading when that only repeats the item's title. */
function withoutTitle(readme: string, title: string) {
  const match = /^\s*#\s+(.+?)\s*#*\s*(?:\r?\n|$)/.exec(readme);
  return match && match[1]!.trim().toLowerCase() === title.trim().toLowerCase()
    ? readme.slice(match[0].length)
    : readme;
}
