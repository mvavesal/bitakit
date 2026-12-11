import { defineEvents, event } from '@bitakit/core';
import type { WorkflowFinished } from './index.js';

// A run of its own ended (a reusable flow's run inside a step is part of its caller's): the app
// tells people about a failed workflow from it.
export default defineEvents({
  finished: event<WorkflowFinished>(),
});
