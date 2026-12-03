'use client';
import { Button } from '@bitakit/ui/components';
import type { ProductsView } from '../../catalog-views.js';
import { Filters, SearchField, useActiveFilters } from './filters.js';
import { ProductGrid } from './product-card.js';

/**
 * A list of products to browse: the facet filters in a side column, and above the cards the search,
 * how many products match and a way to clear the filters. All of it lives in the URL. `shallow` and
 * the link props are those of `Filters` and `ProductGrid`; `busy` marks a list that is reloading.
 */
export function ProductBrowser({
  view,
  empty,
  basePath = '',
  filesBase = '',
  shallow = false,
  busy = false,
}: {
  view: ProductsView;
  empty: string;
  basePath?: string;
  filesBase?: string;
  shallow?: boolean;
  busy?: boolean;
}) {
  const { active, clear } = useActiveFilters(shallow);
  const count = view.products.length;
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside aria-label="Filters" className="lg:sticky lg:top-6 lg:self-start">
        <Filters facets={view.facets} shallow={shallow} />
      </aside>
      <section aria-label="Products" aria-busy={busy} className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <SearchField shallow={shallow} className="sm:max-w-sm" />
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {count === 1 ? '1 product' : `${count} products`}
          </p>
          {active && (
            <Button variant="ghost" size="sm" className="ms-auto" onClick={clear}>
              Clear filters
            </Button>
          )}
        </div>
        <ProductGrid
          products={view.products}
          empty={empty}
          basePath={basePath}
          filesBase={filesBase}
        />
      </section>
    </div>
  );
}
