'use client';
import { useEffect, useState } from 'react';
import Copy from 'reicon-react/icons/Copy';
import CopySuccess from 'reicon-react/icons/CopySuccess';
import { cn } from 'cn';
import { useTranslation } from '../../hooks/use-translation.js';
import { Button } from './button.js';
import { cardSurface } from './card-surface.js';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.js';

/**
 * A code sample in a text (from KnightCMS, 2026-12-11): one quiet frame with the language and
 * Copy, the code as plain text (nothing is run or rendered), scrolling inside when long.
 */
export function CodeBlock({ language, code }: { language: string; code: string }) {
  const say = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copyLabel = copied
    ? say('foundationUI.codeBlock.copied', undefined, 'Copied')
    : say('foundationUI.codeBlock.copy', undefined, 'Copy');
  return (
    <div className={cn(cardSurface, 'overflow-hidden')}>
      <div className="flex items-center justify-between gap-2 border-b-(length:--border-width) border-border/70 bg-muted/30 py-1 ps-3 pe-1">
        <span className="font-mono text-xs text-muted-foreground">
          {language || say('foundationUI.codeBlock.code', undefined, 'Code')}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground hover:text-foreground"
              aria-label={copyLabel}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(code)
                  .then(() => setCopied(true))
                  .catch(() => undefined);
              }}
            >
              {copied ? <CopySuccess aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{copyLabel}</TooltipContent>
        </Tooltip>
      </div>
      <pre className="max-h-80 overflow-auto px-3 py-2.5 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
