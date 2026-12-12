'use client';
import { useEffect, useRef, useState } from 'react';
import { useAuth, useService, useServiceState, useTranslation } from '@bitakit/ui';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@bitakit/ui/components';
import Sparkles from 'reicon-react/icons/Sparkles';
import type { AssistantAbout } from '../../index.js';
import type { AssistantPanelApi, AssistantPanelState } from '../../services/panel.js';
import { AssistantPanel } from '../../chat/panel.js';

// The assistant's button beside quick search, for people inside an organization; the panel opens
// beside the page. Without an organization (or when the operations are not published) it hides.
// A chat belongs to one person in one organization: switching either starts the panel afresh.
export const order = 5;

export default function AssistantButton() {
  const say = useTranslation();
  const panel = useService('ai-assistant.panel' as never) as AssistantPanelApi | undefined;
  const open = useServiceState(
    'ai-assistant.panel' as never,
    (state: unknown) => (state as AssistantPanelState).open,
    false,
  ) as boolean;
  const { user, organizationId } = useAuth();
  const who = user && organizationId ? `${user.id}:${organizationId}` : '';
  const [about, setAbout] = useState<AssistantAbout | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!panel || !who) {
      setAbout(null);
      return;
    }
    let live = true;
    panel.about(who).then(
      (value) => live && setAbout(value),
      () => live && setAbout(null),
    );
    return () => {
      live = false;
    };
  }, [panel, who]);
  if (!panel || !about || !who) return null;
  const setOpen = (value: boolean) => {
    panel.setOpen(value);
    if (!value) trigger.current?.focus({ preventScroll: true });
  };
  const label = open
    ? say('aiAssistant.close', { name: about.name }, `Close ${about.name}`)
    : say('aiAssistant.open', { name: about.name }, about.name);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Sparkles aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <AssistantPanel key={who} panel={panel} about={about} open={open} onOpenChange={setOpen} />
    </>
  );
}
