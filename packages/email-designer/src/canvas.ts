import type { CanvasView } from '@bitakit/canvas';
import type { EmailDesignerSession } from './react.js';
import type { EmailOp } from './steps.js';

const labels: Record<EmailOp['op'], string> = {
  add: 'Add a block',
  zone: 'Change a block area',
  remove: 'Remove blocks',
  update: 'Edit block values',
  move: 'Move a block',
  duplicate: 'Duplicate blocks',
  document: 'Edit email properties',
  rebuild: 'Replace the block layout',
};

/** Read the native draft and selection on demand. Checking and applying edits stays with the editor. */
export function emailCanvasView(
  session: Pick<EmailDesignerSession, 'snapshot' | 'selection'>,
  record: { viewId: string; documentId: string; locale: string; version: number },
): CanvasView {
  return {
    editor: 'email-designer',
    documentId: record.documentId,
    viewId: record.viewId,
    operations: Object.entries(labels).map(([id, label]) => ({ id, label })),
    read() {
      const current = session.snapshot();
      return {
        version: record.version,
        locale: current.locale || record.locale,
        draft: current.document,
        selection: session.selection?.get() ?? null,
      };
    },
  };
}
