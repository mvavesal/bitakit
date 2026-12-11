import { defineSettings } from '@bitakit/core';
import PlugIcon from 'reicon-react/icons/Plug';

// No values of its own: the section is the page in `ui/settings/page.tsx`, under Organization.
export default defineSettings(
  {},
  {
    title: 'Integrations',
    description: 'The services the organization connects to: their keys, events and actions.',
    icon: PlugIcon,
    category: 'organization',
    order: 45,
    path: 'integrations',
  },
);
