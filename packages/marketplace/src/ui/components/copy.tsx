'use client';
import { useEffect, useState } from 'react';
import Copy from 'reicon-react/icons/Copy';
import TickCircle from 'reicon-react/icons/TickCircle';
import { Button } from '@bitakit/ui/components';

/** Copies text to the clipboard; `copied` stays true for two seconds after. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return { copied, copy };
}

/** A small button that copies `text`, then shows a tick and says "Copied" for two seconds. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const { copied, copy } = useCopy();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
      onClick={() => void copy(text)}
    >
      {copied ? <TickCircle aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </Button>
  );
}
