'use client';
import { useMemo } from 'react';
import { PluginSlot } from '@bitakit/ui';
import { WorkflowEditor } from '../components/workflow-editor.js';

// Served at /workflows/<id>: one workflow, its steps and its runs. The screen is a replaceable
// part: a file `ui/slots/workflows.editor.tsx` renders instead and gets the same `id`.
export default function WorkflowPage({ params }: { params: { id: string } }) {
  const payload = useMemo(() => ({ id: params.id }), [params.id]);
  return (
    <PluginSlot
      name="workflows.editor"
      payload={payload}
      fallback={<WorkflowEditor key={params.id} id={params.id} />}
    />
  );
}
