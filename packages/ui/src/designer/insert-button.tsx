'use client';
import type { ComponentProps } from 'react';
import { Button } from '../components/primitives/button.js';
import Add from 'reicon-react/icons/Add';
/** A designer's side insertion affordance, shared without changing its pointer-only behavior. */
export function DesignerInsertButton({
  side,
  ...props
}: ComponentProps<typeof Button> & { side: 'left' | 'right' }) {
  return (
    <Button
      {...props}
      data-slot="button"
      type="button"
      variant="outline"
      size="icon-xs"
      tabIndex={-1}
      className={`absolute top-1/2 z-10 size-5 -translate-y-1/2 rounded-full bg-background text-muted-foreground shadow-xs hover:border-primary hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary ${side === 'left' ? '-left-2.5' : '-right-2.5'} transition-[opacity,scale] duration-150 ease-out starting:scale-75 starting:opacity-0 motion-reduce:transition-none`}
    >
      <Add aria-hidden="true" className="size-3" />
    </Button>
  );
}
