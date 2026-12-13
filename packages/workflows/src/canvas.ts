import type { CanvasView } from '@bitakit/canvas';
import type { WorkflowView } from './index.js';

/** Present the current draft to Canvas. Step inputs, credentials and run data stay in the editor. */
export function workflowCanvasView(
  viewId: string,
  documentId: string,
  current: () => { view: Pick<WorkflowView, 'version' | 'graph'>; selected: string | null },
): CanvasView {
  return {
    editor: 'workflows',
    viewId,
    documentId,
    operations: [
      { id: 'insertStep', label: 'Insert a step' },
      { id: 'withValues', label: 'Edit step settings' },
      { id: 'removeStep', label: 'Remove a step' },
    ],
    read() {
      const { view, selected } = current();
      const block = view.graph.blocks.find(({ id }) => id === selected);
      return {
        version: view.version,
        draft: view.graph,
        locale: '',
        selection: block ? { id: block.id, kind: 'block', label: block.definition } : null,
      };
    },
  };
}
