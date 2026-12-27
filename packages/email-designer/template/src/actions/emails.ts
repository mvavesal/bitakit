import { defineAction } from '@bitakit/core';
import Sms from 'reicon-react/icons/Sms';

/** The app's emails in the sidebar. */
export default defineAction({
  title: 'Emails',
  icon: Sms,
  href: '/email-designer',
  slots: ['shell.navigation'],
});
