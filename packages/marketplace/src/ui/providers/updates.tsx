'use client';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useAuth, useRuntimeInventory, useService } from '@bitakit/ui';
import { inventoryPackages } from '../../installed.js';

/**
 * Starts the update count of `marketplace.browse` (the badge of `marketplace.open`) with the
 * app's packages. Only the browser knows them, from the runtime inventory, which services cannot
 * read; the count itself stays in the service's store. It counts again when the package list,
 * the signed-in person or the active organization changes (Instant items' install state belongs
 * to the organization), not when only the live part of the inventory changes. Where the app
 * serves the operations, it waits until someone is signed in. Renders its children unchanged.
 */
export default function MarketplaceUpdates({ children }: { children?: ReactNode }) {
  // The count needs the packages only, so this app-wide reader does not follow the running state.
  const inventory = useRuntimeInventory({ live: false });
  const browse = useService('marketplace.browse');
  const { user, organizationId, pending, error } = useAuth();
  const packages = useMemo(() => JSON.stringify(inventoryPackages(inventory)), [inventory]);
  const userId = user?.id;
  useEffect(() => {
    // An app that serves the marketplace's operations answers them only to a signed-in person: signed
    // out there is nothing to count, and the request would be refused on every sign-in page (401).
    // An app without sign-in (`error`: no authentication service) counts as before.
    const signedOut = !userId && !error;
    if (!pending && !(browse?.served && signedOut)) void browse?.checkUpdates(JSON.parse(packages));
  }, [browse, packages, pending, userId, organizationId, error]);
  return <>{children}</>;
}
