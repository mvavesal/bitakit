import { defineSettings } from '@bitakit/core';
import CardIcon from 'reicon-react/icons/Card';

// No values of its own: the section is the page in `ui/settings/page.tsx`, under Organization.
export default defineSettings(
  {},
  {
    title: 'Plan and billing',
    description: "The organization's plan, its payments and invoices.",
    icon: CardIcon,
    category: 'organization',
    order: 30,
    path: 'billing',
  },
);
