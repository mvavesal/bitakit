'use client';
import { MarketplaceAccess, MarketplaceSignedOut } from '../components/marketplace-access.js';
import { useEffect, useMemo, useState } from 'react';
import Shop5 from 'reicon-react/icons/Shop5';
import Warning from 'reicon-react/icons/Warning';
import Refresh from 'reicon-react/icons/Refresh';
import { useQueryStates } from 'nuqs';
import { useRuntimeInventory, useService, useServiceState } from '@bitakit/ui';
import { Button, PageHeader, Skeleton } from '@bitakit/ui/components';
import { filterParsers, statusParser } from '../../filters.js';
import { installedView, inventoryPackages, withPackageState } from '../../installed.js';
import { EmptyItems } from '../components/empty-items.js';
import { ItemBrowser } from '../components/item-browser.js';

// Served at /marketplace: what the marketplace has for this app and for every BitaKit app. The
// filters live in the URL; each change loads the list (services/browse.ts says from where). The
// app's packages (its runtime inventory) mark package items installed here, and Status narrows the
// loaded list to what this organization has installed or can update, without loading it again.
export default function MarketplacePage() {
  return (
    <MarketplaceAccess>
      <Content />
    </MarketplaceAccess>
  );
}

function Content() {
  const [filters] = useQueryStates(filterParsers);
  const [{ status }] = useQueryStates(statusParser);
  const inventory = useRuntimeInventory({ live: false });
  const packages = useMemo(() => inventoryPackages(inventory), [inventory]);
  const browse = useService('marketplace.browse');
  const list = useServiceState('marketplace.browse', (state) => state.list, {
    view: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  const query = JSON.stringify(filters);
  // Try again loads the same list once more.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    void browse?.list(JSON.parse(query));
  }, [browse, query, attempt]);
  const view = useMemo(
    () =>
      list.view &&
      installedView(
        { ...list.view, items: list.view.items.map((item) => withPackageState(item, packages)) },
        status,
      ),
    [list.view, packages, status],
  );
  if (list.status === 'unauthorized') return <MarketplaceSignedOut />;
  const product = view?.facets.scope[0]?.label.replace(/^For /, '');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={<Shop5 aria-hidden="true" />}
        title="Marketplace"
        subtitle={`Templates, plugins and more${product ? ` for ${product}` : ''} and every BitaKit app.`}
      />
      {list.status === 'error' && !view ? (
        <div role="alert">
          <EmptyItems
            icon={<Warning aria-hidden="true" />}
            title="The marketplace could not be loaded"
            description={list.error}
            action={
              <Button variant="outline" onClick={() => setAttempt((count) => count + 1)}>
                <Refresh aria-hidden="true" data-icon="inline-start" />
                Try again
              </Button>
            }
          />
        </div>
      ) : !view ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <ItemBrowser
          view={view}
          empty="The marketplace has nothing for this app yet."
          basePath="/marketplace"
          filesBase={browse?.url}
          shallow
          busy={list.status === 'loading'}
        />
      )}
    </div>
  );
}
