import { defineSettings, setting } from '@bitakit/core';
import BellIcon from 'reicon-react/icons/Bell';
import { z } from 'zod';

// A person's choices, kept on the server where the app has `@bitakit/server-settings`, so the
// inbox reads them before it tells or mails anyone. The topics come from the plugins, so these are
// records and not one setting per topic:
// - `topics`: topic id → where they get it (`app`, `email`, both, or `[]` for off). A topic that
//   is absent keeps its own default.
// - `places`: in an app with places, each place's own switches (`topics`) and whether it sends
//   anything at all (`off`). Nothing is inherited between places or from the organization.
// Both are drawn by pages, not as generated fields: this section's page (organization topics) and
// `PlaceNotifications` on each place's own page.
const channels = z.array(z.enum(['app', 'email'])).max(2);
const choices = z.record(z.string().max(120), channels);
const place = z.object({ off: z.boolean().optional(), topics: choices.optional() });
export default defineSettings(
  {
    topics: setting({ default: {} as z.infer<typeof choices>, schema: choices, hidden: true }),
    places: setting({
      default: {} as Record<string, z.infer<typeof place>>,
      schema: z.record(z.string().max(191), place),
      hidden: true,
    }),
  },
  {
    title: 'Notifications',
    description: 'What you hear about, in the app and by email.',
    icon: BellIcon,
    category: 'organization',
    order: 30,
  },
);
