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
import type { AppCard as AppCardData } from '../../catalog-views.js';
import { Monogram } from './media.js';

/** A BitaKit app and what the marketplace has for it. The whole card is the link. */
export function AppCard({ app, href }: { app: AppCardData; href: string }) {
  return (
    <Card
      size="sm"
      className="relative transition-shadow hover:shadow-md has-focus-visible:ring-(length:--focus-ring-width) has-focus-visible:ring-ring/50"
    >
      <CardHeader className="gap-3">
        <Monogram text={app.name} />
        <CardTitle>
          <Link href={href} className="outline-none after:absolute after:inset-0">
            {app.name}
          </Link>
        </CardTitle>
        <CardDescription className="line-clamp-2">{app.summary}</CardDescription>
      </CardHeader>
      <CardFooter className="mt-auto flex flex-wrap gap-1.5">
        <Badge variant="secondary">
          {app.products} {app.products === 1 ? 'product' : 'products'}
        </Badge>
        {app.kinds.map((kind) => (
          <Badge key={kind.id} variant="outline">
            {kind.label}
          </Badge>
        ))}
      </CardFooter>
    </Card>
  );
}
