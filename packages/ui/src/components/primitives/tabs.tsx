'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import { Tabs as TabsPrimitive } from 'radix-ui';

// The app's only tabs, always animated (root AGENTS.md): one indicator slides to the active trigger, like the thumb of Pink
// Studio's SegmentTrack, and the active panel fades in. Motion follows the theme's duration and stops for reduced motion.

function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      orientation={orientation}
      data-orientation={orientation}
      className={cn('group/tabs flex gap-2 data-[orientation=horizontal]:flex-col', className)}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  'group/tabs-list relative isolate inline-flex w-fit items-center justify-center rounded-(--radius-control) p-[3px] text-muted-foreground group-data-[orientation=horizontal]/tabs:h-8 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none',
  {
    variants: {
      variant: {
        default: 'bg-muted',
        line: 'gap-1 bg-transparent',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

type Indicator = { x: number; y: number; width: number; height: number; vertical: boolean };

/**
 * Measures the active item and keeps measuring when the selection, the labels or the size change. Shared with the
 * segmented control (segmented.tsx), so every switch in the app slides the same way.
 */
function useIndicator(
  list: React.RefObject<HTMLDivElement | null>,
  active = '[data-slot="tabs-trigger"][data-state="active"]',
  items = '[data-slot="tabs-trigger"]',
) {
  const [indicator, setIndicator] = React.useState<Indicator | null>(null);
  // The first position appears in place; only later changes slide.
  const [animated, setAnimated] = React.useState(false);
  React.useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const measure = () => {
      const current = element.querySelector<HTMLElement>(active);
      // Radix writes the orientation onto the list itself (also when it comes from the Tabs root), so read it there.
      const vertical =
        (element.getAttribute('aria-orientation') ?? element.dataset.orientation) === 'vertical';
      setIndicator(
        current
          ? {
              x: current.offsetLeft,
              y: current.offsetTop,
              width: current.offsetWidth,
              height: current.offsetHeight,
              vertical,
            }
          : null,
      );
    };
    measure();
    const frame = requestAnimationFrame(() => setAnimated(true));
    const mutations = new MutationObserver(measure);
    mutations.observe(element, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-state', 'aria-pressed', 'data-orientation', 'aria-orientation'],
    });
    const resizes = new ResizeObserver(measure);
    resizes.observe(element);
    element.querySelectorAll(items).forEach((trigger) => resizes.observe(trigger));
    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resizes.disconnect();
    };
  }, [list, active, items]);
  return { indicator, animated };
}
/** The sliding pill's look (tabs and segmented controls). */
const indicatorClass =
  'pointer-events-none absolute top-0 left-0 -z-10 rounded-[max(0px,calc(var(--radius-control)-3px))] bg-background shadow-sm dark:border dark:border-input dark:bg-input/30';
const indicatorMotion =
  'transition-[transform,width,height] duration-[var(--theme-motion-duration,220ms)] ease-[var(--theme-motion-ease,cubic-bezier(0.2,0,0,1))] motion-reduce:transition-none';

function TabsList({
  className,
  variant = 'default',
  children,
  ref,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  const list = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(ref, () => list.current as HTMLDivElement);
  const { indicator, animated } = useIndicator(list);
  const line = variant === 'line';
  return (
    <TabsPrimitive.List
      ref={list}
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    >
      {indicator && (
        <span
          aria-hidden
          data-slot="tabs-indicator"
          className={cn(
            line ? 'pointer-events-none absolute top-0 left-0 -z-10 bg-foreground' : indicatorClass,
            animated && indicatorMotion,
          )}
          style={
            line
              ? indicator.vertical
                ? {
                    transform: `translate(${indicator.x + indicator.width + 2}px, ${indicator.y}px)`,
                    width: 2,
                    height: indicator.height,
                  }
                : {
                    transform: `translate(${indicator.x}px, ${indicator.y + indicator.height + 3}px)`,
                    width: indicator.width,
                    height: 2,
                  }
              : {
                  transform: `translate(${indicator.x}px, ${indicator.y}px)`,
                  width: indicator.width,
                  height: indicator.height,
                }
          }
        />
      )}
      {children}
    </TabsPrimitive.List>
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-[max(0px,calc(var(--radius-control)-3px))] border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-colors duration-[var(--theme-motion-duration,150ms)] group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        'data-[state=active]:text-foreground dark:data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        'flex-1 rounded-md text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:animate-[tabs-in_var(--theme-motion-duration,220ms)_cubic-bezier(0.2,0,0,1)] motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  );
}

export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  tabsListVariants,
  useIndicator,
  indicatorClass,
  indicatorMotion,
};
