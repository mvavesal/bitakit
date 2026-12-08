'use client';
import { useMemo } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { CopyButton } from './copy.js';
import { codeLanguage, highlight } from './highlight.js';

/**
 * A block of code to read and copy, in the theme's colors and radius: a head with its language
 * (or `label`) and a Copy button, then the code, highlighted when its language is known
 * (`highlight.ts`), in one line per line that scrolls sideways when long. `copyLabel` names what
 * the button copies, for screen readers.
 */
export function CodeBlock({
  code,
  language,
  label,
  copyLabel = 'Copy the code',
}: {
  code: string;
  language?: string;
  label?: string;
  copyLabel?: string;
}) {
  const content = useMemo(
    () => toJsxRuntime(highlight(code, language), { Fragment, jsx, jsxs }),
    [code, language],
  );
  const name = label ?? codeLanguage(language)?.label ?? language;
  return (
    <div className="not-prose my-6 min-w-0 overflow-hidden rounded-lg border bg-muted/40 first:mt-0 last:mb-0">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/60 py-1 ps-4 pe-1">
        <span className="truncate font-mono text-xs text-muted-foreground">{name}</span>
        <CopyButton text={code} label={copyLabel} />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-sm leading-relaxed">
        <code>{content}</code>
      </pre>
    </div>
  );
}
