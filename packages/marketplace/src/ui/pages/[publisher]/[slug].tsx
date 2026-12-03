'use client';
import { useEffect } from 'react';
import { useQueryStates } from 'nuqs';
import { Action, useService, useServiceState } from '@bitakit/ui';
import { Button, Skeleton } from '@bitakit/ui/components';
import { versionParser } from '../../../filters.js';
import { ProductDetail, type ProductPageData } from '../../components/product-detail.js';

// Served at /marketplace/<publisher>/<slug>: one product, its state in this organization and the
// Install button; browse-only (no server operations), its download instead. `?version=` opens an
// older version.
export default function MarketplaceProductPage({
  params,
}: {
  params: { publisher: string; slug: string };
}) {
  const id = `${params.publisher}/${params.slug}`;
  const [{ version }] = useQueryStates(versionParser);
  const browse = useService('marketplace.browse');
  const product = useServiceState('marketplace.browse', (state) => state.product, {
    data: null,
    key: '',
    status: 'loading' as const,
    error: '',
  });
  useEffect(() => {
    void browse?.product(id, version ?? undefined);
  }, [browse, id, version]);
  if (!product.data)
    return product.status === 'error' ? (
      <p role="alert" className="text-sm text-destructive">
        {product.error}
      </p>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  const data = product.data;
  return (
    <ProductDetail
      product={data}
      back={{ href: '/marketplace', label: 'Marketplace' }}
      basePath="/marketplace"
      filesBase={browse?.url}
      {...(browse?.served
        ? { install: <Install product={data} /> }
        : { download: browse?.download(data) })}
    />
  );
}

/**
 * The Install (or Update) button while this organization can install the product; ProductDetail says
 * why not otherwise.
 */
function Install({ product }: { product: ProductPageData }) {
  const state = product.install?.state ?? 'installable';
  if (state !== 'installable' && state !== 'update') return null;
  return (
    <Action id="marketplace.install" input={{ id: product.id, version: product.version }}>
      <Button>{state === 'update' ? `Update to ${product.version}` : undefined}</Button>
    </Action>
  );
}
