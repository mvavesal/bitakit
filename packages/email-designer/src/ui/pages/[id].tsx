'use client';
import { useMemo } from 'react';
import { PluginSlot } from '@bitakit/ui';
import { EmailEditor } from '../components/email-editor.js';

// Served at /email-designer/<id>: one email in the designer (`?locale=` names the language; without
// it the plugin's default one). The screen is a replaceable part: a file
// `ui/slots/email-designer.editor.tsx` in the app or in another plugin renders instead and gets the
// same `documentId` and `locale`.
export default function EmailPage({ params }: { params: { id: string } }) {
  const locale =
    typeof window === 'undefined'
      ? undefined
      : (new URLSearchParams(window.location.search).get('locale') ?? undefined);
  const payload = useMemo(() => ({ documentId: params.id, locale }), [params.id, locale]);
  return (
    <PluginSlot
      name="email-designer.editor"
      payload={payload}
      fallback={<EmailEditor documentId={params.id} locale={locale} />}
    />
  );
}
