'use client';
import { Badge } from './primitives/badge.js';

export type ActionBadgeProps = {
  /** The Action's `badge`, for example `control.badge` from `useAction`, `useSlot` or `useNavigation`. */
  badge: string | number | undefined;
  /** Placement only, for example `ms-auto` to end a full-width row. */
  className?: string;
};

/** Whether an Action's `badge` shows: anything but `undefined`, `''` or `0`. */
export function hasActionBadge(badge: string | number | undefined): badge is string | number {
  return badge !== undefined && badge !== '' && badge !== 0;
}

/**
 * An Action's `badge` as the standard secondary Badge, rendered after the title by the standard
 * navigation and menu renderers. Renders nothing for `undefined`, `''` or `0`. Its text joins the
 * control's accessible name, so an Action with a count also gives a `tooltip` that says what the
 * number means.
 */
export function ActionBadge({ badge, className }: ActionBadgeProps) {
  if (!hasActionBadge(badge)) return null;
  return (
    <Badge variant="secondary" className={className}>
      {badge}
    </Badge>
  );
}
