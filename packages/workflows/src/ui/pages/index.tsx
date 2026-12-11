'use client';
import { PluginSlot } from '@bitakit/ui';
import { WorkflowList } from '../components/workflow-list.js';

// Served at /workflows: the organization's workflows. The list is a replaceable part: a file
// `ui/slots/workflows.list.tsx` in the app or in another plugin renders instead.
export default function WorkflowsPage() {
  return <PluginSlot name="workflows.list" fallback={<WorkflowList />} />;
}
