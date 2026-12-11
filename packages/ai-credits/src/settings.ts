import { defineSettings } from '@bitakit/core';
import CoinsIcon from 'reicon-react/icons/Coins';

// No values of its own: the section is the page in `ui/settings/page.tsx`, under Organization.
export default defineSettings(
  {},
  {
    title: 'AI credits',
    description: "The organization's AI credits, what they were used for, and monthly limits.",
    icon: CoinsIcon,
    category: 'organization',
    order: 41,
    path: 'ai-credits',
  },
);
