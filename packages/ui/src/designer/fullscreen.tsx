'use client';

import { useId, useState, type ReactNode } from 'react';
import { Button } from '../components/primitives/button.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/primitives/dialog.js';
import Maximize from 'reicon-react/icons/Maximize';
import Minimize from 'reicon-react/icons/Minimize';

// No zoom-in on open or close (2026-11-30): a canvas measures its connection points while it mounts, and a 95 % scale then
// left every line a little off its handles until the next change.
export const fullscreenDialogLayout =
  'top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 ring-0 sm:max-w-none data-[state=open]:animate-none data-[state=closed]:animate-none';

export function DesignerFullscreenToggle({
  full,
  label,
  toggle,
  id,
  opensDialog = false,
}: {
  full: boolean;
  label: string;
  toggle(): void;
  id?: string;
  opensDialog?: boolean;
}) {
  return (
    <Button
      data-slot="button"
      data-designer-fullscreen=""
      id={id}
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-haspopup={opensDialog && !full ? 'dialog' : undefined}
      aria-pressed={full}
      title={label}
      onClick={toggle}
    >
      {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
    </Button>
  );
}

/** Shared by every designer. Escape and the restore button return focus to the same control on the page. */
export function DesignerFullscreen({
  title,
  description,
  enterLabel,
  exitLabel,
  children,
}: {
  title: string;
  description: string;
  enterLabel: string;
  exitLabel: string;
  children: (full: boolean, toggle: ReactNode) => ReactNode;
}) {
  const id = useId();
  const [full, setFull] = useState(false);
  const label = full ? exitLabel : enterLabel;
  const toggle = (
    <DesignerFullscreenToggle
      id={full ? id + '-full' : id}
      label={label}
      full={full}
      opensDialog
      toggle={() => setFull(!full)}
    />
  );
  return (
    <>
      {!full && children(false, toggle)}
      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent
          showCloseButton={false}
          className={fullscreenDialogLayout}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById(id + '-full')?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById(id)?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          {full && children(true, toggle)}
        </DialogContent>
      </Dialog>
    </>
  );
}
