'use client';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useAuth, useRuntimeInventory, useService } from '@bitakit/ui';
import { inventoryPackages } from '../../installed.js';

/**
 * Starts the update count of `marketplace.browse` (the badge of `marketplace.open`) with the
 * app's packages. Only the browser knows them, from the runtime inventory, which services cannot
 * read; the count itself stays in the service's store. It counts again when the package list,
 * the signed-in person or the active organization changes (Instant items' install state belongs
 * to the organization), not when only the live part of the inventory changes. Renders its
 * children unchanged.
 */
export default function MarketplaceUpdates({ children }: { children?: ReactNode }) {
  const inventory = useRuntimeInventory();
  const browse = useService('marketplace.browse');
  const { user, organizationId, pending } = useAuth();
  const packages = useMemo(() => JSON.stringify(inventoryPackages(inventory)), [inventory]);
  const userId = user?.id;
  useEffect(() => {
    if (!pending) void browse?.checkUpdates(JSON.parse(packages));
  }, [browse, packages, pending, userId, organizationId]);
  return <>{children}</>;
}
