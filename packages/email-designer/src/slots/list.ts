import { defineSlot } from '@bitakit/core';

// A replaceable part: the screen that lists the emails (`/email-designer`). The plugin renders its own
// list; one file `ui/slots/email-designer.list.tsx` in the app or in another plugin renders instead.
export default defineSlot({ accepts: 'component', policy: 'single' });
