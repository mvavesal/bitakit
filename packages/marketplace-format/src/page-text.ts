import { fromMarkdown } from 'mdast-util-from-markdown';
import { toString } from 'mdast-util-to-string';

// Reading a page text (`marketplace/README.md`) the way the page check needs it: its sections,
// the pictures it shows, raw HTML and code. Parsed with the standard Markdown parser, so a
// heading inside a code block is not a section.

/** The sections of the page outline, in order. `always` ones are part of every page. */
export const pageSections = Object.freeze([
  { id: 'what-you-get', title: 'What you get', always: true },
  { id: 'set-it-up', title: 'Set it up', always: false },
  { id: 'how-to-use', title: 'How to use it', always: true },
  { id: 'configuration', title: 'Configuration', always: false },
  { id: 'permissions', title: 'Permissions', always: false },
  { id: 'extend-it', title: 'Extend it', always: false },
  { id: 'good-to-know', title: 'Good to know', always: false },
  { id: 'support', title: 'Support', always: false },
] as const);
export type PageSectionId = (typeof pageSections)[number]['id'];

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** The outline section a heading names, if any: its title, whatever the case and punctuation. */
function sectionOf(heading: string): PageSectionId | undefined {
  const value = slug(heading);
  return pageSections.find((section) => value === slug(section.title) || value === section.id)?.id;
}

type Node = {
  type: string;
  depth?: number;
  url?: string;
  value?: string;
  /** The normalized label of a reference (`![alt][label]`) and of its definition. */
  identifier?: string;
  children?: Node[];
};

/** What a page text holds, as the check reads it. */
export type PageText = {
  /** Characters of the text without HTML comments (the outline's notes and block markers). */
  readonly length: number;
  /** The outline sections it has, with the plain text under each heading. */
  readonly sections: Readonly<Partial<Record<PageSectionId, string>>>;
  /**
   * The addresses of the pictures it shows, as written: inline ones, and those written by
   * reference with the address of their definition.
   */
  readonly images: readonly string[];
  /** Raw HTML other than comments. */
  readonly html: readonly string[];
  /** The content of its code blocks and inline code. */
  readonly code: readonly string[];
  /** The addresses its links go to, as written: inline ones and those written by reference. */
  readonly links: readonly string[];
};

/** Reads a Markdown page text. */
export function readPageText(markdown: string): PageText {
  const tree = fromMarkdown(markdown) as Node;
  const sections: Partial<Record<PageSectionId, string>> = {};
  const images: string[] = [];
  const html: string[] = [];
  const code: string[] = [];
  const links: string[] = [];
  // Comments only: HTML between two comments of one block is still HTML.
  const isComment = (value: string) => value.replace(/<!--[\s\S]*?-->/g, '').trim() === '';
  // `![alt][label]` shows the picture its definition (`[label]: address`) names. A definition
  // may stand anywhere in the text, so they are gathered first; the first of a label counts, as
  // Markdown has it.
  const definitions = new Map<string, string>();
  const define = (node: Node) => {
    if (node.type === 'definition' && node.identifier && node.url)
      if (!definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    node.children?.forEach(define);
  };
  define(tree);
  const visit = (node: Node) => {
    if (node.type === 'image' && node.url) images.push(node.url);
    if (node.type === 'imageReference' && node.identifier) {
      const url = definitions.get(node.identifier);
      if (url) images.push(url);
    }
    if (node.type === 'link' && node.url) links.push(node.url);
    if (node.type === 'linkReference' && node.identifier) {
      const url = definitions.get(node.identifier);
      if (url) links.push(url);
    }
    if (node.type === 'html' && node.value && !isComment(node.value)) html.push(node.value);
    if ((node.type === 'code' || node.type === 'inlineCode') && node.value) code.push(node.value);
    node.children?.forEach(visit);
  };
  visit(tree);
  let current: PageSectionId | undefined;
  for (const node of tree.children ?? []) {
    if (node.type === 'heading' && (node.depth ?? 1) <= 2) {
      current = node.depth === 2 ? sectionOf(toString(node)) : undefined;
      if (current) sections[current] ??= '';
      continue;
    }
    if (!current || (node.type === 'html' && isComment(node.value ?? ''))) continue;
    const text = toString(node).trim();
    if (text) sections[current] = `${sections[current] ? `${sections[current]}\n` : ''}${text}`;
  }
  return {
    length: markdown.replace(/<!--[\s\S]*?-->/g, '').trim().length,
    sections,
    images,
    html,
    code,
    links,
  };
}
