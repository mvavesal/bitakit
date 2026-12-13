'use client';
import FilterRemove from 'reicon-react/icons/FilterRemove';
import FilterSearch from 'reicon-react/icons/FilterSearch';
import SearchStatus from 'reicon-react/icons/SearchStatus';
import Box from 'reicon-react/icons/Box';
import TickCircle from 'reicon-react/icons/TickCircle';
import Shop5 from 'reicon-react/icons/Shop5';
import {
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
  SheetClose,
  SheetFooter,
} from '@bitakit/ui/components';
import type { ItemsView } from '../../catalog-views.js';
import type { InstallFilter } from '../../filters.js';
import { EmptyItems } from './empty-items.js';
import { FeaturedItems } from './featured-items.js';
import { Filters, SearchField, useActiveFilters } from './filters.js';
import { ItemGrid } from './item-card.js';

/**
 * A list of items to browse: the facet filters in a side column, and above the cards the search
 * and, at the right edge, a way to clear the filters and how many items match. All of it lives in the URL. While nothing
 * narrows the list, the featured items lead the page as banners (`FeaturedItems`). `shallow` and
 * the link props are those of `Filters` and `ItemGrid`; `busy` marks a list that is reloading.
 * An empty list says why: no results for the search, no match for the filters, nothing installed
 * or nothing to update (with a way back to everything), or `empty` when nothing narrows it.
 */
export function ItemBrowser({
  view,
  empty,
  basePath = '',
  filesBase = '',
  shallow = false,
  busy = false,
}: {
  view: ItemsView;
  empty: string;
  basePath?: string;
  filesBase?: string;
  shallow?: boolean;
  busy?: boolean;
}) {
  const { active, narrowed, query, status, clear } = useActiveFilters(shallow);
  const count = view.items.length;
  const featured = active ? [] : view.items.filter((item) => item.featured && item.media.cover);
  return (
    <div className="flex flex-col gap-10">
      <FeaturedItems items={featured} basePath={basePath} filesBase={filesBase} />
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block lg:self-start">
          <Filters facets={view.facets} shallow={shallow} />
        </aside>
        <section aria-label="Items" aria-busy={busy} className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SearchField shallow={shallow} className="sm:max-w-sm" />
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="lg:hidden">
                  <FilterSearch aria-hidden="true" data-icon="inline-start" /> Filters
                </Button>
              </SheetTrigger>
              <SheetContent side="left">
                <SheetHeader>
                  <SheetTitle>Filters</SheetTitle>
                  <SheetDescription>Choose what you need and how to install it.</SheetDescription>
                </SheetHeader>
                <div className="min-h-0 overflow-y-auto px-4">
                  <Filters facets={view.facets} shallow={shallow} />
                </div>
                <SheetFooter>
                  <SheetClose asChild>
                    <Button>Show {count === 1 ? '1 item' : count + ' items'}</Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
            <div className="ms-auto flex items-center gap-4">
              {/* An empty list offers this in its own empty state instead. */}
              {active && count > 0 && (
                <Button variant="ghost" size="sm" onClick={clear}>
                  <FilterRemove aria-hidden="true" data-icon="inline-start" />
                  Clear filters
                </Button>
              )}
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {count === 1 ? '1 item' : `${count} items`}
              </p>
            </div>
          </div>
          <ItemGrid
            items={view.items}
            empty={
              active ? (
                <NoMatch query={query} status={narrowed ? null : status} onClear={clear} />
              ) : (
                empty
              )
            }
            basePath={basePath}
            filesBase={filesBase}
          />
        </section>
      </div>
    </div>
  );
}

/**
 * Why a narrowed list is empty, with a way back to every item: nothing installed or nothing to
 * update (`status` alone narrows it), no results for the search, or no match for the filters.
 */
function NoMatch({
  query,
  status,
  onClear,
}: {
  query: string;
  status: InstallFilter | null;
  onClear: () => void;
}) {
  const showAll = (
    <Button variant="outline" onClick={onClear}>
      <Shop5 aria-hidden="true" data-icon="inline-start" />
      Browse all items
    </Button>
  );
  const clearFilters = (
    <Button variant="outline" onClick={onClear}>
      <FilterRemove aria-hidden="true" data-icon="inline-start" />
      Clear filters
    </Button>
  );
  if (status === 'installed')
    return (
      <EmptyItems
        icon={<Box aria-hidden="true" />}
        title="Nothing installed yet"
        description="Items you install from the marketplace show up here."
        action={showAll}
      />
    );
  if (status === 'update')
    return (
      <EmptyItems
        icon={<TickCircle aria-hidden="true" />}
        title="Everything is up to date"
        description="None of your installed items has a newer version."
        action={showAll}
      />
    );
  if (query)
    return (
      <EmptyItems
        icon={<SearchStatus aria-hidden="true" />}
        title={`No results for “${query}”`}
        description="Check the spelling or try other words. Clearing the filters shows every item again."
        action={clearFilters}
      />
    );
  return (
    <EmptyItems
      icon={<FilterSearch aria-hidden="true" />}
      title="No items match these filters"
      description="Try fewer filters, or clear them to see every item."
      action={clearFilters}
    />
  );
}
