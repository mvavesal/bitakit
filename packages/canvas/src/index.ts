import { serviceKey } from '@bitakit/core';

/** A stable address in a single mounted editor. A selection belongs to that view only. */
export type CanvasSelection = {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
};
export type CanvasOperation = { readonly id: string; readonly label: string };
export type CanvasSnapshot = {
  readonly editor: string;
  readonly viewId: string;
  readonly documentId: string;
  readonly locale: string;
  /** Version of the persisted record. Unsaved edits do not change it. */
  readonly version: number;
  /** Local revision of the observed draft within this runtime. Never a storage precondition. */
  readonly revision: number;
  readonly selection: CanvasSelection | null;
  readonly operations: readonly CanvasOperation[];
};

/** Editors supply current metadata on demand. The draft itself stays in the editor. */
export type CanvasView = Pick<CanvasSnapshot, 'editor' | 'viewId' | 'documentId' | 'operations'> & {
  read(): Pick<CanvasSnapshot, 'locale' | 'version' | 'selection'> & {
    /** Stable for the same draft. Replace on edit, for example an immutable document reference. */
    readonly draft: object | string | number;
  };
};

export type CanvasSession = {
  /** Attach the foreground view. Cleanup of a previous view never disconnects its replacement. */
  attach(view: CanvasView): () => void;
  /** Read the current view, or null when no editor is attached. */
  inspect(): CanvasSnapshot | null;
};

export const canvasSession = serviceKey<CanvasSession>('canvas.session');

/** One foreground view per runtime. Releasing it never restores a background document implicitly. */
export function createCanvasSession(): CanvasSession & { stop(): void } {
  let active: CanvasView | undefined;
  let previous: ReturnType<CanvasView['read']>['draft'] | undefined;
  let locale: string | undefined;
  let revision = 0;
  let stopped = false;
  function detach() {
    active = undefined;
    previous = undefined;
    locale = undefined;
  }
  return {
    attach(view) {
      if (stopped) throw new Error('Canvas session has stopped.');
      detach();
      const mounted = { ...view, read: () => view.read() };
      active = mounted;
      return () => {
        if (active === mounted) detach();
      };
    },
    inspect() {
      const view = active;
      if (!view) return null;
      const state = view.read();
      if (active !== view) return null;
      if (state.draft !== previous || state.locale !== locale) revision++;
      previous = state.draft;
      locale = state.locale;
      return {
        editor: view.editor,
        viewId: view.viewId,
        documentId: view.documentId,
        locale: state.locale,
        version: state.version,
        revision,
        selection: state.selection && {
          id: state.selection.id,
          kind: state.selection.kind,
          label: state.selection.label,
        },
        operations: view.operations.map(({ id, label }) => ({ id, label })),
      };
    },
    stop() {
      stopped = true;
      detach();
    },
  };
}
