'use client';
import { useEffect, useMemo } from 'react';
import { useQueryStates } from 'nuqs';
import Flash from 'reicon-react/icons/Flash';
import TickCircle from 'reicon-react/icons/TickCircle';
import Trash from 'reicon-react/icons/Trash2';
import { Action, useRuntimeInventory, useService, useServiceState } from '@bitakit/ui';
import { Button, DropdownMenuItem, Skeleton } from '@bitakit/ui/components';
import { versionParser } from '../../../filters.js';
import { inventoryPackages, withPackageState } from '../../../installed.js';
import { ItemDetail, type ItemPageData } from '../../components/item-detail.js';

// Served at /marketplace/<publisher>/<slug>: one item and its state in this organization. Install
// installs an Instant item where the app serves the marketplace's operations, and Install's menu
// uninstalls it once installed; browse-only (none served) it explains how, and the file is in the
// menu. A package the app has (its runtime inventory) reads Installed or Update, with the steps to
// update or remove it. `?version=` opens an older version.
export default function MarketplaceItemPage({
  params,
}: {
  params: { publisher: string; slug: string };
}) {
  const id = `${params.publisher}/${params.slug}`;
  const [{ version }] = useQueryStates(versionParser);
  const browse = useService('marketplace.browse');
  const inventory = useRuntimeInventory();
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
      filesBase={browse?.url}
      download={browse?.download(data)}
      install={browse?.served ? <Install item={data} /> : undefined}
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
