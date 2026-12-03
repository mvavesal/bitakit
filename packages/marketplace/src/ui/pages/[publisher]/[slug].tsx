'use client';
import { useEffect } from 'react';
import { useQueryStates } from 'nuqs';
import { Action, useService, useServiceState } from '@bitakit/ui';
import { Button, Skeleton } from '@bitakit/ui/components';
import { versionParser } from '../../../filters.js';
import { ItemDetail, type ItemPageData } from '../../components/item-detail.js';

// Served at /marketplace/<publisher>/<slug>: one item, its state in this organization and the
// Install button; browse-only (no server operations), its download instead. `?version=` opens an
// older version.
export default function MarketplaceItemPage({
  params,
}: {
  params: { publisher: string; slug: string };
}) {
  const id = `${params.publisher}/${params.slug}`;
  const [{ version }] = useQueryStates(versionParser);
  const browse = useService('marketplace.browse');
  const item = useServiceState('marketplace.browse', (state) => state.item, {
    data: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  useEffect(() => {
    void browse?.item(id, version ?? undefined);
  }, [browse, id, version]);
  if (!item.data)
    return item.status === 'error' ? (
      <p role="alert" className="text-sm text-destructive">
        {item.error}
      </p>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  const data = item.data;
  return (
    <ItemDetail
      item={data}
      back={{ href: '/marketplace', label: 'Marketplace' }}
      basePath="/marketplace"
      listHref="/marketplace"
      filesBase={browse?.url}
      {...(browse?.served
        ? { install: <Install item={data} /> }
        : { download: browse?.download(data) })}
    />
  );
}

/**
 * The Install (or Update) button while this organization can install the item; ItemDetail says
 * why not otherwise.
 */
function Install({ item }: { item: ItemPageData }) {
  const state = item.install?.state ?? 'installable';
  if (state !== 'installable' && state !== 'update') return null;
  return (
    <Action id="marketplace.install" input={{ id: item.id, version: item.version }}>
      <Button>{state === 'update' ? `Update to ${item.version}` : undefined}</Button>
    </Action>
  );
}
