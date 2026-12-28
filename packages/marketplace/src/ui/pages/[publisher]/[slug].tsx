'use client';
import { MarketplaceAccess, MarketplaceSignedOut } from '../../components/marketplace-access.js';
import { useEffect, useMemo, useId } from 'react';
import { useQueryStates } from 'nuqs';
import Flash from 'reicon-react/icons/Flash';
import TickCircle from 'reicon-react/icons/TickCircle';
import Trash from 'reicon-react/icons/Trash2';
import { Action, useRuntimeInventory, useService, useServiceState } from '@bitakit/ui';
import { Button, DropdownMenuItem, Skeleton } from '@bitakit/ui/components';
import { versionParser } from '../../../filters.js';
import { inventoryPackages, withPackageState } from '../../../installed.js';
import { ItemDetail, type ItemPageData } from '../../components/item-detail.js';

// Served at /marketplace/<publisher>/<slug>: one item and its state in this organization. One
// button follows the state of an Instant item where the app serves the marketplace's operations:
// Install, Update, or Uninstall once it is installed and current (beside Update, Uninstall is in
// the "…" menu); browse-only (none served) Install explains how. The file is in the "…" menu. A
// package the app has (its runtime inventory) reads Uninstall or Update, with the steps to remove
// or update it. `?version=` opens an older version.
export default function MarketplaceItemPage(props: {
  params: { publisher: string; slug: string };
}) {
  return (
    <MarketplaceAccess>
      <Content {...props} />
    </MarketplaceAccess>
  );
}

function Content({ params }: { params: { publisher: string; slug: string } }) {
  const id = `${params.publisher}/${params.slug}`;
  const [{ version }] = useQueryStates(versionParser);
  const browse = useService('marketplace.browse');
  const inventory = useRuntimeInventory({ live: false });
  const packages = useMemo(() => inventoryPackages(inventory), [inventory]);
  const item = useServiceState('marketplace.browse', (state) => state.item, {
    data: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  useEffect(() => {
    void browse?.item(id, version ?? undefined);
  }, [browse, id, version]);
  const more = useServiceState('marketplace.browse', (state) => state.more, { key: '', items: [] });
  useEffect(() => {
    void browse?.more(params.publisher);
  }, [browse, params.publisher]);
  const publisherHref = `/marketplace/${encodeURIComponent(params.publisher)}`;
  const moreRow = useMemo(
    () =>
      more.key === params.publisher
        ? {
            title: `More from ${params.publisher}`,
            items: more.items
              .filter((entry) => entry.id !== id)
              .map((entry) => withPackageState(entry, packages)),
            href: publisherHref,
          }
        : undefined,
    [more, params.publisher, id, packages, publisherHref],
  );
  if (item.status === 'unauthorized') return <MarketplaceSignedOut />;
  if (!item.data)
    return item.status === 'error' ? (
      <p role="alert" className="text-sm text-destructive">
        {item.error}
      </p>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  const data = withPackageState(item.data, packages);
  return (
    <ItemDetail
      item={data}
      back={{ href: '/marketplace', label: 'Marketplace' }}
      basePath="/marketplace"
      listHref="/marketplace"
      publisherHref={publisherHref}
      more={moreRow}
      filesBase={browse?.url}
      download={browse?.download(data)}
      install={browse?.served ? <MainButton item={data} /> : undefined}
      uninstall={
        browse?.served ? (
          <Action
            id="marketplace.uninstall"
            input={{ id: data.id, title: data.title }}
            kind="menuItem"
          >
            <DropdownMenuItem variant="destructive">
              <Trash aria-hidden="true" />
              Uninstall
            </DropdownMenuItem>
          </Action>
        ) : undefined
      }
    />
  );
}

/**
 * The one button of an Instant item, by its state in this organization: Install, Update to the
 * newer version, or Uninstall once it is installed and current (asked for again before it is
 * removed). Where nothing can be done it is disabled: Installed for an item this app cannot
 * remove, Install for one it cannot install, and ItemDetail's Requirements and Information say why.
 */
function MainButton({ item }: { item: ItemPageData }) {
  const reasonId = useId();
  const install = item.install;
  const state = install?.state ?? 'installable';
  if (install?.state === 'installed')
    return install.removable ? (
      <Action id="marketplace.uninstall" input={{ id: item.id, title: item.title }}>
        <Button variant="outline">
          <Trash aria-hidden="true" data-icon="inline-start" />
          Uninstall
        </Button>
      </Action>
    ) : (
      <Button disabled>
        <TickCircle aria-hidden="true" data-icon="inline-start" />
        Installed
      </Button>
    );
  if (install?.state === 'unavailable' || install?.state === 'needs')
    return (
      <div className="flex max-w-xs flex-col gap-2">
        <Button disabled aria-describedby={reasonId}>
          <Flash aria-hidden="true" data-icon="inline-start" />
          Install
        </Button>
        <p id={reasonId} className="text-sm text-muted-foreground">
          {install.state === 'needs'
            ? `Required first: ${install.reasons.join(', ')}`
            : install.reason}
        </p>
      </div>
    );
  return (
    <Action id="marketplace.install" input={{ id: item.id, version: item.version }}>
      <Button>
        <Flash aria-hidden="true" data-icon="inline-start" />
        {state === 'update' ? `Update to ${item.version}` : 'Install'}
      </Button>
    </Action>
  );
}
