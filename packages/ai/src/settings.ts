import { defineSettings, setting } from '@bitakit/core';
import MagicStarIcon from 'reicon-react/icons/MagicStar';
import { z } from 'zod';

// The organization's choice among the app's models. The page in `ui/settings/page.tsx` shows and
// changes them; changing needs `organizationSettings: ['manage']` (`@bitakit/server-settings`).
export default defineSettings(
  {
    models: setting({
      default: [] as string[],
      scope: 'organization',
      schema: z.array(z.string().min(1).max(120)).max(50),
      label: 'Models the organization offers',
      hidden: true,
    }),
    defaultModel: setting({
      default: '',
      scope: 'organization',
      schema: z.string().max(120),
      label: "The organization's default model",
      hidden: true,
    }),
  },
  {
    title: 'AI',
    description: 'The models the organization offers and what they used.',
    icon: MagicStarIcon,
    category: 'organization',
    order: 40,
    path: 'ai',
  },
);
