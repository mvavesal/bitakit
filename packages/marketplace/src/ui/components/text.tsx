'use client';
import Markdown, { type Components } from 'react-markdown';
import { fileUrl } from './media.js';

/** The files a README may show as pictures: its listing's own, served by the marketplace. */
export type MarkdownFiles = {
  base: string;
  item: { readonly id: string; readonly version: string };
  names: readonly string[];
};

/**
 * Markdown from a listing (its README) or built by a page. Raw HTML is dropped and react-markdown
 * keeps only safe link URLs. Pictures show only when they are files the listing names (`files`,
 * written as relative paths such as `images/editor.png`); any other picture shows its alt text,
 * so a README never loads from elsewhere. Styled by the typography plugin (`styles.css`).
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
  const components: Components = {
    img: ({ src, alt }) => {
      const name = typeof src === 'string' ? src.replace(/^\.\//, '') : '';
      if (files && files.names.includes(name))
        return (
          <img
            src={fileUrl(files.base, files.item, name)}
            alt={alt ?? ''}
            loading="lazy"
            className="rounded-xl"
          />
        );
      return alt ? <span>{alt}</span> : null;
    },
  };
  return (
    <div
      className={
        size === 'sm'
          ? 'prose prose-sm max-w-none'
          : // A page's text: a readable line length, and headings that stay below the page's own
            // section titles (text-xl).
            'prose max-w-3xl prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-xl prose-h2:mt-8 prose-h2:mb-3 prose-h2:text-lg prose-h3:text-base'
      }
    >
      <Markdown skipHtml components={components}>
        {children}
      </Markdown>
    </div>
  );
}
