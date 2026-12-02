import Shop5 from 'reicon-react/icons/Shop5';
import { defineAction } from '@bitakit/core';

/**
 * marketplace.open: the link to the marketplace page. It has no placement of its own; the host
 * places it (a slot of its navigation, or `<ActionLink action="marketplace.open">`).
 */
export default defineAction({
  title: 'Marketplace',
  icon: Shop5,
  href: '/marketplace',
});
