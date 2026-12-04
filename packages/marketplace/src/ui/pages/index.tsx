'use client';
import { useEffect, useMemo } from 'react';
import { useQueryStates } from 'nuqs';
import { useRuntimeInventory, useService, useServiceState } from '@bitakit/ui';
import { PageHeader, Skeleton } from '@bitakit/ui/components';
import { filterParsers, statusParser } from '../../filters.js';
import { installedView, inventoryPackages, withPackageState } from '../../installed.js';
import { ItemBrowser } from '../components/item-browser.js';

// Served at /marketplace: what the marketplace has for this app and for every BitaKit app. The
// filters live in the URL; each change loads the list (services/browse.ts says from where). The
// app's packages (its runtime inventory) mark package items installed here, and Status narrows the
// loaded list to what this organization has installed or can update, without loading it again.
export default function MarketplacePage() {
  const [filters] = useQueryStates(filterParsers);
  const [{ status }] = useQueryStates(statusParser);
  const inventory = useRuntimeInventory();
  const packages = useMemo(() => inventoryPackages(inventory), [inventory]);
  const browse = useService('marketplace.browse');
  const list = useServiceState('marketplace.browse', (state) => state.list, {
    view: null,
    status: 'loading' as const,
    error: '',
  });
  const query = JSON.stringify(filters);
  useEffect(() => {
    void browse?.list(JSON.parse(query));
  }, [browse, query]);
  const view = useMemo(
    () =>
      list.view &&
      installedView(
        { ...list.view, items: list.view.items.map((item) => withPackageState(item, packages)) },
        status,
      ),
    [list.view, packages, status],
  );
  const product = view?.facets.scope[0]?.label.replace(/^For /, '');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Marketplace"
        subtitle={`Templates, plugins and more${product ? ` for ${product}` : ''} and every BitaKit app.`}
      />
      {list.status === 'error' && !view ? (
        <p role="alert" className="text-sm text-destructive">
          {list.error}
        </p>
      ) : !view ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <ItemBrowser
          view={view}
          empty="Nothing matches these filters."
          basePath="/marketplace"
          filesBase={browse?.url}
          shallow
          busy={list.status === 'loading'}
        />
      )}
    </div>
  );
}
