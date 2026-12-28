'use client';
import { MarketplaceAccess, MarketplaceSignedOut } from '../../components/marketplace-access.js';
import { useEffect, useMemo } from 'react';
import { useQueryStates } from 'nuqs';
import { useRuntimeInventory, useService, useServiceState } from '@bitakit/ui';
import { Skeleton } from '@bitakit/ui/components';
import { filterParsers, statusParser } from '../../../filters.js';
import { installedView, inventoryPackages, withPackageState } from '../../../installed.js';
import { ItemBrowser } from '../../components/item-browser.js';
import { PublisherHead } from '../../components/publisher-head.js';

// Served at /marketplace/<publisher>: who the publisher is (its profile) and everything it has
// for this app and every BitaKit app, with the marketplace's filters. Its items' pages link back
// here ("More from", the publisher's name).
export default function MarketplacePublisherPage(props: { params: { publisher: string } }) {
  return (
    <MarketplaceAccess>
      <Content {...props} />
    </MarketplaceAccess>
  );
}

function Content({ params }: { params: { publisher: string } }) {
  const id = params.publisher;
  const [filters] = useQueryStates(filterParsers);
  const [{ status }] = useQueryStates(statusParser);
  const inventory = useRuntimeInventory({ live: false });
  const packages = useMemo(() => inventoryPackages(inventory), [inventory]);
  const browse = useService('marketplace.browse');
  const profile = useServiceState('marketplace.browse', (state) => state.publisher, {
    data: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  const list = useServiceState('marketplace.browse', (state) => state.list, {
    view: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  const query = useMemo(() => ({ ...filters, publisher: id }), [filters, id]);
  const key = JSON.stringify(query);
  useEffect(() => {
    void browse?.publisher(id);
  }, [browse, id]);
  useEffect(() => {
    void browse?.list(JSON.parse(key));
  }, [browse, key]);
  // The list before this one (the marketplace's) never shows here.
  const own = list.key === key ? list.view : null;
  const view = useMemo(
    () =>
      own &&
      installedView(
        { ...own, items: own.items.map((item) => withPackageState(item, packages)) },
        status,
      ),
    [own, packages, status],
  );
  if (profile.status === 'unauthorized' || list.status === 'unauthorized')
    return <MarketplaceSignedOut />;
  const back = { href: '/marketplace', label: 'Marketplace' };
  return (
    <div className="flex flex-col gap-10">
      {profile.data && profile.key === id ? (
        <PublisherHead publisher={profile.data} back={back} />
      ) : profile.status === 'error' ? (
        <p role="alert" className="text-sm text-destructive">
          {profile.error}
        </p>
      ) : (
        <Skeleton className="h-36 w-full" />
      )}
      {view ? (
        <ItemBrowser
          view={view}
          empty="This publisher has nothing for this app yet."
          basePath="/marketplace"
          filesBase={browse?.url}
          busy={list.status === 'loading'}
        />
      ) : list.status === 'error' && list.key === key ? (
        <p role="alert" className="text-sm text-destructive">
          {list.error}
        </p>
      ) : (
        <Skeleton className="h-64 w-full" />
      )}
    </div>
  );
}
