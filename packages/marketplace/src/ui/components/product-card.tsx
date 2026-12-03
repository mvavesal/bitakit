'use client';
import { HostLink as Link } from './link.js';
import {
  Badge,
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@bitakit/ui/components';
import type { ProductCard as ProductCardData } from '../../catalog-views.js';
import { InstallBadge } from './install-badge.js';
import { ProductCover, ProductIcon } from './media.js';

/**
 * One product in a list: its picture, icon, name, kind and what it is for, and an Official badge when
 * the marketplace vouches for its publisher (community products stay unmarked). The whole card is the
 * link. `filesBase` is where its pictures live (see `fileUrl`).
 */
export function ProductCard({
  product,
  href,
  filesBase = '',
}: {
  product: ProductCardData;
  href: string;
  filesBase?: string;
}) {
  const app = product.app.id === '*' ? 'Every BitaKit app' : product.app.name;
  return (
    <Card
      size="sm"
      className="group/product relative pt-0 transition-shadow hover:shadow-md has-focus-visible:ring-(length:--focus-ring-width) has-focus-visible:ring-ring/50"
    >
      <div className="relative">
        <ProductCover product={product} base={filesBase} />
        {product.featured && (
          <Badge variant="secondary" className="absolute top-3 right-3 shadow-xs">
            Featured
          </Badge>
        )}
      </div>
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-3">
          <ProductIcon product={product} base={filesBase} />
          <Link href={href} className="truncate outline-none after:absolute after:inset-0">
            {product.title}
          </Link>
        </CardTitle>
        <CardAction>
          <Badge variant="secondary">{product.kind.label}</Badge>
        </CardAction>
        <CardDescription className="line-clamp-2">{product.summary}</CardDescription>
      </CardHeader>
      <CardFooter className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {[app, ...product.categories.map((category) => category.label)].join(' · ')}
        </span>
        {product.trust === 'official' && <Badge variant="outline">Official</Badge>}
        <InstallBadge state={product.install} />
      </CardFooter>
    </Card>
  );
}

/**
 * A grid of product cards, or a short note when nothing matches. Each card links to
 * `<basePath>/<publisher>/<slug>` (`basePath` `''` on the marketplace site, `/marketplace` in an
 * app); `filesBase` is where their pictures live (`''` on the site, its address in an app).
 */
export function ProductGrid({
  products,
  empty,
  basePath = '',
  filesBase = '',
}: {
  products: readonly ProductCardData[];
  empty: string;
  basePath?: string;
  filesBase?: string;
}) {
  if (!products.length)
    return <p className="py-12 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    // Columns follow the grid's own width, so it fits beside a filter column or the full page.
    <div className="@container">
      <div className="grid gap-5 @lg:grid-cols-2 @4xl:grid-cols-3">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            href={`${basePath}/${product.id}`}
            filesBase={filesBase}
          />
        ))}
      </div>
    </div>
  );
}
