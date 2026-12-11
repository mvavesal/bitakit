import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.list: the organization's workflows. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  title: "The organization's workflows",
  description:
    'Each workflow with what starts it, whether it is published and on, and how its last run ended.',
  type: 'query',
  execute: ({ ctx, services }) => getService(services, workflows).list(ctx),
});
