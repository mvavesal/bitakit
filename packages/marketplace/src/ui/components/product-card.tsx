'use client';
import { HostLink as Link } from './link.js';
import {
  Badge,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@bitakit/ui/components';
import type { ProductCard as ProductCardData } from '../../catalog-views.js';
import { Monogram } from './media.js';

/** A BitaKit product and what the marketplace has for it. The whole card is the link. */
export function ProductCard({ product, href }: { product: ProductCardData; href: string }) {
  return (
    <Card
      size="sm"
      className="relative transition-shadow hover:shadow-md has-focus-visible:ring-(length:--focus-ring-width) has-focus-visible:ring-ring/50"
    >
      <CardHeader className="gap-3">
        <Monogram text={product.name} />
        <CardTitle>
          <Link href={href} className="outline-none after:absolute after:inset-0">
            {product.name}
          </Link>
        </CardTitle>
        <CardDescription className="line-clamp-2">{product.summary}</CardDescription>
      </CardHeader>
      <CardFooter className="mt-auto flex flex-wrap gap-1.5">
        <Badge variant="secondary">
          {product.items} {product.items === 1 ? 'item' : 'items'}
        </Badge>
        {product.kinds.map((kind) => (
          <Badge key={kind.id} variant="outline">
            {kind.label}
          </Badge>
        ))}
      </CardFooter>
    </Card>
  );
}
