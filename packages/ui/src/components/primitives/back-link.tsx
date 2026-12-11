import type { ElementType, ReactNode } from 'react';
import ArrowLeftIcon from 'reicon-react/icons/ArrowLeft';
import { cn } from 'cn';
import { Button } from './button.js';

/**
 * The way back to the parent page, above a page's title (`PageHeader before`). A plain link, so a
 * direct page load works too; `as` takes the host router's link.
 */
export function BackLink({
  href,
  children,
  as: Link = 'a',
  className,
}: {
  href: string;
  children: ReactNode;
  as?: ElementType;
  className?: string;
}) {
  return (
    <Button asChild variant="ghost" size="sm" className={cn('w-fit justify-start', className)}>
      <Link href={href} data-slot="back-link">
        <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
        {children}
      </Link>
    </Button>
  );
}
