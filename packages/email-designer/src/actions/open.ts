import Sms from 'reicon-react/icons/Sms';
import { defineAction } from '@bitakit/core';

/**
 * email-designer.open: the link to the emails page. It has no placement of its own; the host places
 * it (a slot of its navigation, or `<ActionLink action="email-designer.open">`).
 */
export default defineAction({
  title: 'Emails',
  icon: Sms,
  href: '/email-designer',
});
