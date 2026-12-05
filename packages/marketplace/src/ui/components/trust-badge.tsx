'use client';
import People from 'reicon-react/icons/People';
import Verify from 'reicon-react/icons/Verify';
import { Badge } from '@bitakit/ui/components';
import type { Trust } from '../../curation.js';

/**
 * Whether the marketplace vouches for an item's publisher: Official, or Community for every other
 * publisher. Cards show only Official; the item page names both.
 */
export function TrustBadge({ trust }: { trust: Trust }) {
  return trust === 'official' ? (
    <Badge title="A publisher the marketplace vouches for.">
      <Verify aria-hidden="true" data-icon="inline-start" />
      Official
    </Badge>
  ) : (
    <Badge variant="outline" title="A community publisher.">
      <People aria-hidden="true" data-icon="inline-start" />
      Community
    </Badge>
  );
}
