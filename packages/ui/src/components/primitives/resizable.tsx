'use client';

import * as React from 'react';
import { cn } from 'cn';
import { Group, Panel, Separator } from 'react-resizable-panels';

// shadcn's Resizable on react-resizable-panels v4 (Group, Panel, Separator). The handle is a hairline with an optional grip;
// keyboard resizing (arrow keys) comes from the library.
function ResizablePanelGroup({ className, ...props }: React.ComponentProps<typeof Group>) {
  return (
    <Group
      data-slot="resizable-panel-group"
      className={cn('flex size-full aria-[orientation=vertical]:flex-col', className)}
      {...props}
    />
  );
}

function ResizablePanel(props: React.ComponentProps<typeof Panel>) {
  return <Panel data-slot="resizable-panel" {...props} />;
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: React.ComponentProps<typeof Separator> & { withHandle?: boolean }) {
  return (
    <Separator
      data-slot="resizable-handle"
      className={cn(
        'relative flex w-px items-center justify-center bg-border outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2 focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      {...props}
    >
      {withHandle && (
        <div aria-hidden="true" className="z-10 flex h-8 w-1.5 shrink-0 rounded-full bg-border" />
      )}
    </Separator>
  );
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
