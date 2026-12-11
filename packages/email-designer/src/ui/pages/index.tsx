'use client';
import { PluginSlot } from '@bitakit/ui';
import { EmailList } from '../components/email-list.js';

// Served at /email-designer: the emails. The list is a replaceable part: a file
// `ui/slots/email-designer.list.tsx` in the app or in another plugin renders instead of the plugin's own.
export default function EmailsPage() {
  return <PluginSlot name="email-designer.list" fallback={<EmailList />} />;
}
