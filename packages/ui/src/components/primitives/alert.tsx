// Vendored from the official ReUI registry (@reui/alert) with BitaKit adapters: the surface radius comes from the
// theme (`rounded-card`), the tones read the theme's message tones (`--alert-*`, theme.css) instead of ReUI's
// info/success/warning colours, `destructive` is the error tone and `muted` the quiet hint; the actions sit under the text and
// wrap, and move beside it only in a page-wide box (`@2xl`, not ReUI's `@sm`: in a side panel they squeezed the text).
// Keep these adapters when updating from the registry.
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from 'cn';

const alertVariants = cva(
  [
    '@container relative w-full text-sm border-(length:--border-width) has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] grid-cols-[0_1fr] grid gap-y-0.5 items-center [&>svg:not([class*=size-])]:size-4',
    'has-[>[data-slot=alert-title]+[data-slot=alert-description]]:[&_[data-slot=alert-action]]:@2xl:row-end-3',
    'has-[>[data-slot=alert-title]+[data-slot=alert-description]]:items-start',
    'has-[>[data-slot=alert-title]+[data-slot=alert-description]]:[&_svg]:translate-y-0.5',
    'rounded-card',
    'px-3.5',
    'py-3',
    'has-[>svg]:gap-x-2.5',
  ],
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        // BitaKit adapter: the quiet hint (Notice): muted surface, no border colour, muted icon.
        muted: 'border-transparent bg-muted/60 text-muted-foreground [&>svg]:text-muted-foreground',
        destructive: 'border-alert-error-border bg-alert-error-surface [&>svg]:text-alert-error',
        info: 'border-alert-info-border bg-alert-info-surface [&>svg]:text-alert-info',
        success: 'border-alert-success-border bg-alert-success-surface [&>svg]:text-alert-success',
        warning: 'border-alert-warning-border bg-alert-warning-surface [&>svg]:text-alert-warning',
        invert:
          'border-foreground bg-foreground text-background [&_[data-slot=alert-description]]:text-background/70',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight', className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        'text-muted-foreground col-start-2 grid justify-items-start gap-1 text-sm [&_p]:leading-relaxed',
        className,
      )}
      {...props}
    />
  );
}

function AlertAction({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-action"
      className={cn(
        'flex flex-wrap gap-1.5 col-start-2 mt-2 justify-start @2xl:mt-0 @2xl:col-start-3 @2xl:row-start-1 @2xl:justify-end @2xl:self-center',
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction, alertVariants };
