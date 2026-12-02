'use client';
import { useEffect } from 'react';
import { useQueryStates } from 'nuqs';
import { useService, useServiceState } from '@bitakit/ui';
import { PageHeader, Skeleton } from '@bitakit/ui/components';
import { filterParsers } from '../../filters.js';
import { Filters } from '../components/filters.js';
import { ItemGrid } from '../components/item-card.js';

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
  const product = list.view?.facets.scope[0]?.label.replace(/^For /, '');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Marketplace"
        subtitle={`Templates, plugins and more${product ? ` for ${product}` : ''} and every BitaKit app.`}
      />
      {list.status === 'error' && !list.view ? (
        <p role="alert" className="text-sm text-destructive">
          {list.error}
        </p>
      ) : !list.view ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-4">
          <aside aria-label="Filters">
            <Filters facets={list.view.facets} shallow />
          </aside>
          <section
            aria-label="Items"
            aria-busy={list.status === 'loading'}
            className="lg:col-span-3"
          >
            <ItemGrid
              items={list.view.items}
              empty="Nothing matches these filters."
              basePath="/marketplace"
              filesBase={browse?.url}
            />
          </section>
        </div>
      )}
    </div>
  );
}
