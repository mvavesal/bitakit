'use client';
import { useEffect } from 'react';
import { useQueryStates } from 'nuqs';
import { useService, useServiceState } from '@bitakit/ui';
import { PageHeader, Skeleton } from '@bitakit/ui/components';
import { filterParsers } from '../../filters.js';
import { ProductBrowser } from '../components/product-browser.js';

// Served at /marketplace: what the marketplace has for this app and for every BitaKit app. The
// filters live in the URL; each change loads the list (services/browse.ts says from where).
export default function MarketplacePage() {
  const [filters] = useQueryStates(filterParsers);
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
  const app = list.view?.facets.scope[0]?.label.replace(/^For /, '');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Marketplace"
        subtitle={`Templates, plugins and more${app ? ` for ${app}` : ''} and every BitaKit app.`}
      />
      {list.status === 'error' && !list.view ? (
        <p role="alert" className="text-sm text-destructive">
          {list.error}
        </p>
      ) : !list.view ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <ProductBrowser
          view={list.view}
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
