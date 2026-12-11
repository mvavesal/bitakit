'use client';
import { Fragment, type ReactNode } from 'react';
import { cn } from 'cn';
import { CodeBlock } from './code-block.js';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table.js';

// A model's text as a chat shows it (from KnightCMS, 2026-12-11): paragraphs, bullet and numbered
// lists, headings, small tables (`| a | b |`), **bold**, `code` and fenced code blocks. Nothing
// else is interpreted, so no markup can be injected.

const bullet = /^\s*[-*•]\s+/;
const numberedLine = /^\s*\d+[.)]\s+/;
const tableLine = /^\s*\|.*\|\s*$/;
const headingLine = /^\s*#{1,6}\s+/;
const ruleLine = /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-*:?\s*$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());

/** The blocks of a text: fenced code kept whole, then paragraphs, lists, headings and tables. */
export function replyBlocks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const fence = /```([\w+-]*)[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let rest = 0;
  let match: RegExpExecArray | null;
  let part = 0;
  while ((match = fence.exec(text))) {
    out.push(...prose(text.slice(rest, match.index), `p${part}`));
    out.push(
      <CodeBlock
        key={`c${part++}`}
        language={match[1] ?? ''}
        code={match[2]!.replace(/\n$/, '')}
      />,
    );
    rest = fence.lastIndex;
  }
  out.push(...prose(text.slice(rest), `p${part}`));
  return out;
}

/** A model's answer as readable blocks, spaced like the rest of a chat. */
export function ReplyText({ text, className }: { text: string; className?: string }) {
  return (
    <div
      data-slot="reply-text"
      className={cn('flex flex-col gap-2 text-sm leading-relaxed', className)}
    >
      {replyBlocks(text)}
    </div>
  );
}

// A list right under a sentence (no blank line between, as models often write) is still a list:
// each chunk is split into runs of plain, bullet, numbered, table and heading lines.
function prose(text: string, prefix: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  if (!text.trim()) return blocks;
  text
    .trim()
    .split(/\n{2,}/)
    .forEach((chunk, chunkIndex) => {
      const lines = chunk.split('\n').filter((line) => line.trim());
      const runs: { kind: 'p' | 'ul' | 'ol' | 'table' | 'h'; lines: string[] }[] = [];
      for (const line of lines) {
        const kind = headingLine.test(line)
          ? 'h'
          : tableLine.test(line)
            ? 'table'
            : bullet.test(line)
              ? 'ul'
              : numberedLine.test(line)
                ? 'ol'
                : 'p';
        const last = runs.at(-1);
        // Each heading is its own block; other lines of one kind run together.
        if (last && last.kind === kind && kind !== 'h') last.lines.push(line);
        else runs.push({ kind, lines: [line] });
      }
      runs.forEach((run, runIndex) => {
        const key = `${prefix}-${chunkIndex}-${runIndex}`;
        if (run.kind === 'h')
          blocks.push(
            <h3 key={key} className="font-semibold">
              {inline(run.lines[0]!.replace(headingLine, '').replace(/\s+#+\s*$/, ''))}
            </h3>,
          );
        else if (run.kind === 'table') blocks.push(table(key, run.lines));
        else if (run.kind === 'ul')
          blocks.push(
            <ul
              key={key}
              className="flex list-disc flex-col gap-0.5 ps-5 marker:text-muted-foreground"
            >
              {run.lines.map((line, i) => (
                <li key={i}>{inline(line.replace(bullet, ''))}</li>
              ))}
            </ul>,
          );
        else if (run.kind === 'ol')
          blocks.push(
            <ol
              key={key}
              className="flex list-decimal flex-col gap-0.5 ps-5 marker:text-muted-foreground"
            >
              {run.lines.map((line, i) => (
                <li key={i}>{inline(line.replace(numberedLine, ''))}</li>
              ))}
            </ol>,
          );
        else
          blocks.push(
            <p key={key} className="whitespace-pre-wrap">
              {inline(run.lines.join('\n'))}
            </p>,
          );
      });
    });
  return blocks;
}

/** A small table: the first line is the head, a `|---|` line under it is skipped. */
function table(key: string, lines: string[]): ReactNode {
  const [head, ...rest] = lines;
  const body = (rest[0] && ruleLine.test(rest[0]) ? rest.slice(1) : rest).map(cells);
  const columns = cells(head!);
  return (
    <Table key={key}>
      <TableHeader>
        <TableRow>
          {columns.map((cell, i) => (
            <TableHead key={i}>{inline(cell)}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {body.map((row, r) => (
          <TableRow key={r}>
            {columns.map((_, i) => (
              <TableCell key={i}>{inline(row[i] ?? '')}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** **bold** and `code` inside a line; everything else stays text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((piece, index) =>
    piece.startsWith('**') && piece.endsWith('**') && piece.length > 4 ? (
      <strong key={index} className="font-semibold">
        {piece.slice(2, -2)}
      </strong>
    ) : piece.startsWith('`') && piece.endsWith('`') && piece.length > 2 ? (
      <code key={index} className="rounded-sm bg-muted px-1 py-0.5 font-mono">
        {piece.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={index}>{piece}</Fragment>
    ),
  );
}
