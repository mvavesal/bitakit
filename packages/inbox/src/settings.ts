import { defineSettings, setting } from '@bitakit/core';
import { z } from 'zod';

// A person's choices: topic id → where they get it (`app`, `email`, both, or `[]` for off). A
// topic that is absent keeps its own default. The topics come from the plugins, so this is one
// record and not one setting per topic. Kept on the server where the app has
// `@bitakit/server-settings`, so the inbox reads them before it tells or mails anyone.
const choices = z.record(z.string().max(120), z.array(z.enum(['app', 'email'])).max(2));

export default defineSettings(
  { topics: setting({ default: {} as z.infer<typeof choices>, schema: choices, hidden: true }) },
  { title: 'Notifications', description: 'What you hear about, in the app and by email.' },
);
