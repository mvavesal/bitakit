import { defineEvents, event } from '@bitakit/core';
import type { IntegrationReceived } from './index.js';

// One request a connected service sent, after its signature was checked and its id counted once.
// Workflows start from it; other plugins may listen too.
export default defineEvents({
  received: event<IntegrationReceived>(),
});
