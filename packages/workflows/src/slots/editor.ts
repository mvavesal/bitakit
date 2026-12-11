import { defineSlot } from '@bitakit/core';
import { z } from 'zod';

// A replaceable part: the screen of one workflow (`/workflows/<id>`), its steps and its runs. The
// plugin renders its own; one file `ui/slots/workflows.editor.tsx` in the app or in another plugin
// renders instead and gets which workflow.
export default defineSlot({
  accepts: 'component',
  policy: 'single',
  payload: z.object({ id: z.string() }),
});
