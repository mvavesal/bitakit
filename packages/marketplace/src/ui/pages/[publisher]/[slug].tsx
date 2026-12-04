'use client';
import { useEffect } from 'react';
import { useQueryStates } from 'nuqs';
import Flash from 'reicon-react/icons/Flash';
import TickCircle from 'reicon-react/icons/TickCircle';
import { Action, useService, useServiceState } from '@bitakit/ui';
import { Button, Skeleton } from '@bitakit/ui/components';
import { versionParser } from '../../../filters.js';
import { ItemDetail, type ItemPageData } from '../../components/item-detail.js';

// Served at /marketplace/<publisher>/<slug>: one item and its state in this organization. Install
// installs an Instant item where the app serves the marketplace's operations; browse-only (none
// served) it explains how, and the file is in Install's menu. `?version=` opens an older version.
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
      download={browse?.download(data)}
      install={browse?.served ? <Install item={data} /> : undefined}
    />
  );
}

/**
 * The Install (or Update) button while this organization can install the item; otherwise a
 * disabled Installed or Install button, and ItemDetail's Requirements and Information say why.
 */
function Install({ item }: { item: ItemPageData }) {
  const state = item.install?.state ?? 'installable';
  if (state === 'installed')
    return (
      <Button disabled>
        <TickCircle aria-hidden="true" data-icon="inline-start" />
        Installed
      </Button>
    );
  if (state !== 'installable' && state !== 'update')
    return (
      <Button disabled>
        <Flash aria-hidden="true" data-icon="inline-start" />
        Install
      </Button>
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
