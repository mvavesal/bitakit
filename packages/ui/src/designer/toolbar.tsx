import type { ReactNode } from 'react';
/** Shared by every designer: one header inside the canvas frame. */
export function DesignerToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b-(length:--border-width) px-2 py-1.5">
      {children}
    </div>
  );
}
