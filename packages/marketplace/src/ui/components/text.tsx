'use client';
import { useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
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
 * lists, strikethrough, links written as addresses); a wide table scrolls sideways on its own.
 * Raw HTML is dropped and react-markdown keeps only safe link URLs. Pictures show only when they
 * are files the listing names (`files`, written as relative paths such as `images/editor.png`)
 * and open at the size of the screen; any other picture shows its alt text, so a README never
 * loads from elsewhere. Styled by the typography plugin (`styles.css`).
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
        return <Picture src={fileUrl(files.base, files.item, name)} alt={alt ?? ''} />;
      return alt ? <span>{alt}</span> : null;
    },
    table: ({ children }) => (
      <div className="overflow-x-auto">
        <table>{children}</table>
      </div>
    ),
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
      <Markdown skipHtml remarkPlugins={[remarkGfm]} components={components}>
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
