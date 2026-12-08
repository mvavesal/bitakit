'use client';
import { useState, type ComponentType } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Element, ElementContent, Root } from 'hast';
import ArrowUpRight from 'reicon-react/icons/ArrowUpRight';
import Danger from 'reicon-react/icons/Danger';
import InfoCircle from 'reicon-react/icons/InfoCircle';
import Lamp from 'reicon-react/icons/Lamp';
import MessageNotif from 'reicon-react/icons/MessageNotif';
import Warning from 'reicon-react/icons/Warning';
import { CodeBlock } from './code-block.js';
import { fileUrl } from './media.js';
import { PictureViewer } from './picture-viewer.js';

/** The files a README may show as pictures: its listing's own, served by the marketplace. */
export type MarkdownFiles = {
  base: string;
  item: { readonly id: string; readonly version: string };
  names: readonly string[];
};

/**
 * Markdown from a listing (its README) or built by a page, with GitHub's additions (tables, task
 * lists, strikethrough, links written as addresses, and the notes written `> [!NOTE]`, `[!TIP]`,
 * `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]`). Code blocks are highlighted by their language,
 * with a Copy button (`CodeBlock`); a wide table scrolls sideways in a rounded frame; headings
 * get GitHub's ids, so a README's `#section` links work. A link to another site opens in a new
 * tab with an arrow; a relative link works when it names one of the listing's files and is plain
 * text otherwise, as there is nothing here to open. Raw HTML is dropped and react-markdown keeps
 * only safe link URLs. Pictures show only when they are files the listing names (`files`, written
 * as relative paths such as `images/editor.png`) and open at the size of the screen; any other
 * picture shows its alt text, so a README never loads from elsewhere. Styled by the typography
 * plugin (`styles.css`).
 */
export function MarkdownText({
  children,
  files,
  size = 'sm',
}: {
  children: string;
  files?: MarkdownFiles;
  size?: 'sm' | 'base';
}) {
  const local = (path: string) => {
    const name = path.replace(/^\.\//, '').split('#')[0]!;
    return files && files.names.includes(name) ? fileUrl(files.base, files.item, name) : undefined;
  };
  const components: Components = {
    img: ({ src, alt }) => {
      const url = typeof src === 'string' ? local(src) : undefined;
      if (url) return <Picture src={url} alt={alt ?? ''} />;
      return alt ? <span>{alt}</span> : null;
    },
    a: ({ href, children }) => {
      if (!href) return <>{children}</>;
      if (/^https?:\/\//i.test(href))
        return (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {children}
            <ArrowUpRight aria-hidden="true" className="ms-0.5 inline size-3.5 align-baseline" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        );
      if (href.startsWith('#') || /^mailto:/i.test(href)) return <a href={href}>{children}</a>;
      const url = local(href);
      return url ? (
        <a href={url} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ) : (
        <>{children}</>
      );
    },
    pre: ({ node }) => {
      const code = node?.children.find(
        (child): child is Element => child.type === 'element' && child.tagName === 'code',
      );
      const classes = code?.properties.className;
      const language = Array.isArray(classes)
        ? classes
            .map(String)
            .find((name) => name.startsWith('language-'))
            ?.slice('language-'.length)
        : undefined;
      return <CodeBlock code={textOf(code).replace(/\n$/, '')} language={language} />;
    },
    table: ({ children }) => (
      <div className="not-prose my-6 overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-sm [&_td]:border-t [&_td]:px-4 [&_td]:py-2.5 [&_td]:align-top [&_th]:bg-muted/60 [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-start [&_th]:font-medium [&_code]:rounded-md [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:whitespace-nowrap">
          {children}
        </table>
      </div>
    ),
    blockquote: ({ node, children }) => {
      const kind = node?.properties.dataAlert;
      const alert = typeof kind === 'string' ? alerts[kind as AlertKind] : undefined;
      if (!alert) return <blockquote>{children}</blockquote>;
      const Icon = alert.icon;
      return (
        <div
          role="note"
          className={`not-prose my-6 flex flex-col gap-1.5 rounded-lg border border-s-4 px-4 py-3 text-sm ${alert.border} [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_code]:rounded-md [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5`}
        >
          <p className={`flex items-center gap-2 font-medium ${alert.text}`}>
            <Icon aria-hidden="true" className="size-4" />
            {alert.label}
          </p>
          {children}
        </div>
      );
    },
  };
  return (
    <div
      className={
        // Headings stop below the item page's frosted bar when a link jumps to them; task lists
        // show their boxes in place of bullets.
        'prose-headings:scroll-mt-24 prose-a:font-medium prose-a:underline-offset-4 prose-li:my-1 [&_.contains-task-list]:list-none [&_.contains-task-list]:ps-0 [&_.task-list-item_input]:me-2 ' +
        (size === 'sm'
          ? 'prose prose-sm max-w-none'
          : // A page's text: a readable line length, and headings that stay below the page's own
            // section titles (text-xl).
            'prose max-w-3xl prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-xl prose-h2:mt-10 prose-h2:mb-3 prose-h2:text-lg prose-h3:mt-8 prose-h3:text-base')
      }
    >
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkAlerts]}
        rehypePlugins={[rehypeHeadingIds]}
        components={components}
      >
        {children}
      </Markdown>
    </div>
  );
}

/** A README's picture: a button that opens it at the size of the screen. */
function Picture({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={alt ? `${alt}: show at full size` : 'Show the picture at full size'}
        onClick={() => setOpen(true)}
        // The typography's own space around a picture, on the button so its focus ring fits.
        className="my-[2em] block w-full cursor-zoom-in rounded-xl outline-none focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50"
      >
        <img src={src} alt={alt} loading="lazy" className="my-0 rounded-xl" />
      </button>
      <PictureViewer
        title={alt || 'Picture'}
        pictures={[{ src, alt }]}
        index={open ? 0 : null}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** The text inside a node, as written. */
function textOf(node: ElementContent | Element | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  return 'children' in node ? node.children.map((child) => textOf(child)).join('') : '';
}

/** A heading's id as GitHub writes it: lower case, punctuation dropped, spaces as dashes. */
function slug(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/**
 * Gives every heading GitHub's id (`slug`); the same heading twice gets -1, -2 after the first.
 * Runs once per text, so the ids are the same on the server and in the browser.
 */
function rehypeHeadingIds() {
  return (tree: Root) => {
    const taken = new Map<string, number>();
    const walk = (node: Root | Element) => {
      for (const child of node.children) {
        if (child.type !== 'element') continue;
        if (!/^h[1-6]$/.test(child.tagName)) {
          walk(child);
          continue;
        }
        const base = slug(textOf(child));
        const count = taken.get(base) ?? 0;
        taken.set(base, count + 1);
        child.properties.id = count ? `${base}-${count}` : base;
      }
    };
    walk(tree);
  };
}

type AlertKind = 'note' | 'tip' | 'important' | 'warning' | 'caution';
/** GitHub's five notes: a label, an icon, and a color for the line at the start and the label. */
const alerts: Record<
  AlertKind,
  { label: string; icon: ComponentType<{ className?: string }>; border: string; text: string }
> = {
  note: {
    label: 'Note',
    icon: InfoCircle,
    border: 'border-s-blue-500',
    text: 'text-blue-700 dark:text-blue-300',
  },
  tip: {
    label: 'Tip',
    icon: Lamp,
    border: 'border-s-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
  important: {
    label: 'Important',
    icon: MessageNotif,
    border: 'border-s-violet-500',
    text: 'text-violet-700 dark:text-violet-300',
  },
  warning: {
    label: 'Warning',
    icon: Warning,
    border: 'border-s-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
  },
  caution: {
    label: 'Caution',
    icon: Danger,
    border: 'border-s-destructive',
    text: 'text-destructive',
  },
};

type MdNode = {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hProperties?: Record<string, unknown> };
};

/**
 * Turns GitHub's notes (a quote whose first line is `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`,
 * `[!WARNING]` or `[!CAUTION]`) into quotes marked `data-alert`, without that first line.
 */
function remarkAlerts() {
  const walk = (node: MdNode) => {
    for (const child of node.children ?? []) {
      if (child.type === 'blockquote') {
        const first = child.children?.[0];
        const text = first?.type === 'paragraph' ? first.children?.[0] : undefined;
        const match =
          text?.type === 'text'
            ? /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i.exec(text.value ?? '')
            : null;
        if (first && text && match) {
          text.value = text.value!.slice(match[0].length);
          if (!text.value) first.children!.shift();
          if (first.children![0]?.type === 'break') first.children!.shift();
          if (!first.children!.length) child.children!.shift();
          child.data = {
            ...child.data,
            hProperties: { ...child.data?.hProperties, dataAlert: match[1]!.toLowerCase() },
          };
        }
      }
      walk(child);
    }
  };
  return (tree: MdNode) => walk(tree);
}
