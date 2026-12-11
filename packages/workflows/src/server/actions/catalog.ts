import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.catalog: the triggers and steps this app offers, with their fields. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  title: 'What workflows can be made of',
  description:
    'The triggers that can start a workflow and the steps it can take, each with its fields.',
  type: 'query',
  execute: ({ services }) => getService(services, workflows).catalog(),
});
