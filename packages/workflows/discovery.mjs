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
    },
    {
      name: 'workflow-triggers',
      directory: 'workflow-triggers',
      runtime: 'server',
      from: '@bitakit/workflows',
      normalize: 'discoverWorkflowTriggers',
    },
  ];
}
