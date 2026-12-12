'use client';
import { useEffect } from 'react';
import { useService } from '@bitakit/ui';
import type { AssistantPanelApi } from './services/panel.js';

/**
 * Tells the assistant what the open page shows, so questions about "this" have an answer: short
 * facts (a record's name and id, a filter, a count), never secrets. They go to the model as data.
 * Without the assistant installed it does nothing.
 */
export function useAssistantScreen(details: Record<string, unknown> | undefined) {
  const panel = useService('ai-assistant.panel' as never) as AssistantPanelApi | undefined;
  const key = details ? JSON.stringify(details) : '';
  useEffect(() => {
    if (!panel) return;
    panel.setDetails(key ? (JSON.parse(key) as Record<string, unknown>) : undefined);
    return () => panel.setDetails(undefined);
  }, [panel, key]);
}

/** Opens the assistant with a question in its prompt (`send`: asked at once in a new chat). */
export function useAssistant() {
  const panel = useService('ai-assistant.panel' as never) as AssistantPanelApi | undefined;
  return {
    available: !!panel,
    ask: (text: string, options?: { send?: boolean }) => panel?.ask(text, options),
    open: () => panel?.setOpen(true),
  };
}
