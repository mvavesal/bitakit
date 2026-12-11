'use client';
import { OrganizationNotifications } from '../../react.js';

// Settings › Organization › Notifications: only what is about the organization itself and the
// person's access to it. What happens inside a place is chosen on that place's own page.
export default function NotificationSettings() {
  return <OrganizationNotifications />;
}
