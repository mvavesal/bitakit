/**
 * Workflow steps and triggers are server files of any plugin:
 * `server/contributions/workflow-steps/<name>.ts` (`defineWorkflowStep`) and
 * `server/contributions/workflow-triggers/<name>.ts` (`defineWorkflowTrigger`). Their id is
 * `<plugin>.<file name>`: stored workflows keep it, so it never changes.
 */
export default function discovery() {
  return [
    {
      name: 'workflow-steps',
      directory: 'workflow-steps',
      runtime: 'server',
      from: '@bitakit/workflows',
      normalize: 'discoverWorkflowSteps',
      scaffold: {
        command: 'workflow-step',
        description: 'Add a server step that returns a result without external effects.',
        plugin: 'workflows',
        source: ({ title }) => `import { defineWorkflowStep } from '@bitakit/workflows';

export default defineWorkflowStep({
  label: '${title}',
  run({ test }) { return { output: { test } }; },
});
`,
      },
    },
    {
      name: 'workflow-triggers',
      directory: 'workflow-triggers',
      runtime: 'server',
      from: '@bitakit/workflows',
      normalize: 'discoverWorkflowTriggers',
      scaffold: {
        command: 'workflow-trigger',
        description: 'Start a workflow from an app event. Connect the verified owner before use.',
        plugin: 'workflows',
        source: ({
          plugin,
          name,
          title,
        }) => `import { defineWorkflowTrigger } from '@bitakit/workflows';

export default defineWorkflowTrigger({
  label: '${title}', event: '${plugin}.${name}',
  // Return { owner, key, data } from a trusted event when ready.
  start() { return null; },
});
`,
      },
    },
  ];
}
