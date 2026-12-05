import Shop5 from 'reicon-react/icons/Shop5';
import { defineAction } from '@bitakit/core';

/**
 * marketplace.open: the link to the marketplace page. It has no placement of its own; the host
 * places it (a slot of its navigation, or `<ActionLink action="marketplace.open">`). Its `badge`
 * is the number of items with an update (`marketplace.browse` counts them), which the navigation
 * shows beside the title; none while nothing has an update or with `catalog.updates: false`.
 */
export default defineAction({
  title: 'Marketplace',
  icon: Shop5,
  href: '/marketplace',
  badge: ({ services }) => services.marketplace.browse.state.get().updates.count || undefined,
  tooltip: ({ services }) => {
    const count = services.marketplace.browse.state.get().updates.count;
    return count ? `${count} ${count === 1 ? 'update' : 'updates'} available` : undefined;
  },
});
