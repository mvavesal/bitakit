import { defineEvents, event } from '@bitakit/core';
import type { CreditLevelEvent } from './index.js';

// After a charge that made the level worse, once per crossing. The inbox (when installed) tells
// the organization's owners and admins; other plugins may listen too.
export default defineEvents({
  low: event<CreditLevelEvent>(),
  empty: event<CreditLevelEvent>(),
});
