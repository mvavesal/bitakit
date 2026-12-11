import Hierarchy from 'reicon-react/icons/Hierarchy';
import { defineAction } from '@bitakit/core';

/**
 * workflows.open: the link to the workflows page. It has no placement of its own; the host places
 * it (a slot of its navigation, or `<ActionLink action="workflows.open">`).
 */
export default defineAction({
  title: 'Workflows',
  icon: Hierarchy,
  href: '/workflows',
});
