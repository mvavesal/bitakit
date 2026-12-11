import { defineSlot } from '@bitakit/core';

// A replaceable part: the screen that lists the workflows (`/workflows`). The plugin renders its
// own list; one file `ui/slots/workflows.list.tsx` in the app or in another plugin renders instead.
export default defineSlot({ accepts: 'component', policy: 'single' });
