import { defineAction } from '@bitakit/core';
import Hierarchy from 'reicon-react/icons/Hierarchy';

/** The organization's workflows in the sidebar. */
export default defineAction({
  title: 'Workflows',
  icon: Hierarchy,
  href: '/workflows',
  slots: ['shell.navigation'],
});
