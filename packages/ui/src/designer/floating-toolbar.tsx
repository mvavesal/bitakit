import type { ReactNode } from 'react';
/** Shared floating action strip for designer blocks. Visibility is owned by the canvas. */
export function DesignerFloatingToolbar({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`absolute right-2 bottom-[calc(100%-0.375rem)] z-10 flex items-center gap-0.5 rounded-lg border-(length:--border-width) border-border bg-popover p-0.5 text-popover-foreground shadow-md transition-[opacity,translate] duration-150 ease-out starting:translate-y-0.5 starting:opacity-0 motion-reduce:transition-none ${className}`}
    >
      {children}
    </div>
  );
}
