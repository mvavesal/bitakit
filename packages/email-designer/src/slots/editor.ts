import { defineSlot } from '@bitakit/core';
import { z } from 'zod';

// A replaceable part: the screen that opens one email in the designer (`/email-designer/<id>`). The
// plugin renders its own; one file `ui/slots/email-designer.editor.tsx` in the app or in another plugin
// renders instead and gets which email and which language.
export default defineSlot({
  accepts: 'component',
  policy: 'single',
  payload: z.object({ documentId: z.string(), locale: z.string().optional() }),
});
