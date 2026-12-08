import type { Element, ElementContent, Root } from 'hast';
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import ini from 'highlight.js/lib/languages/ini';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import type { HLJSApi, Language } from 'highlight.js';

/**
 * Shell with commands that read at a glance: the program at the start of each command, its
 * options and the packages it names stand out, on top of the shell's own strings, variables and
 * comments.
 */
function shell(hljs: HLJSApi): Language {
  const base = bash(hljs);
  return {
    ...base,
    contains: [
      { scope: 'title', match: /(?<=^|[|;&(]\s*|\n\s*)[A-Za-z][\w.-]*(?=\s|$)/, relevance: 0 },
      { scope: 'attr', match: /(?<=\s)--?[A-Za-z][\w-]*/, relevance: 0 },
      { scope: 'string', match: /(?<=\s)@[\w.-]+\/[\w.-]+(?:@[\w.^~<>=*-]+)?/, relevance: 0 },
      ...(base.contains ?? []),
    ],
  };
}

const languages = {
  shell,
  css,
  diff,
  ini,
  javascript,
  json,
  markdown,
  sql,
  typescript,
  xml,
  yaml,
};
type Known = keyof typeof languages;

/** The languages a code block highlights, by the names READMEs write, with the name it shows. */
const names: Record<string, { language: Known; label: string }> = {
  sh: { language: 'shell', label: 'Shell' },
  shell: { language: 'shell', label: 'Shell' },
  bash: { language: 'shell', label: 'Shell' },
  zsh: { language: 'shell', label: 'Shell' },
  console: { language: 'shell', label: 'Shell' },
  terminal: { language: 'shell', label: 'Terminal' },
  css: { language: 'css', label: 'CSS' },
  diff: { language: 'diff', label: 'Diff' },
  ini: { language: 'ini', label: 'INI' },
  toml: { language: 'ini', label: 'TOML' },
  env: { language: 'ini', label: '.env' },
  dotenv: { language: 'ini', label: '.env' },
  js: { language: 'javascript', label: 'JavaScript' },
  javascript: { language: 'javascript', label: 'JavaScript' },
  jsx: { language: 'javascript', label: 'JSX' },
  mjs: { language: 'javascript', label: 'JavaScript' },
  cjs: { language: 'javascript', label: 'JavaScript' },
  json: { language: 'json', label: 'JSON' },
  jsonc: { language: 'json', label: 'JSON' },
  json5: { language: 'json', label: 'JSON' },
  md: { language: 'markdown', label: 'Markdown' },
  markdown: { language: 'markdown', label: 'Markdown' },
  sql: { language: 'sql', label: 'SQL' },
  ts: { language: 'typescript', label: 'TypeScript' },
  typescript: { language: 'typescript', label: 'TypeScript' },
  tsx: { language: 'typescript', label: 'TSX' },
  mts: { language: 'typescript', label: 'TypeScript' },
  html: { language: 'xml', label: 'HTML' },
  xml: { language: 'xml', label: 'XML' },
  svg: { language: 'xml', label: 'SVG' },
  yaml: { language: 'yaml', label: 'YAML' },
  yml: { language: 'yaml', label: 'YAML' },
};

/**
 * The colors of the highlighted parts, GitHub's in light and dark, as utility classes so they
 * follow the app's dark mode. Anything not named here keeps the text color.
 */
const colors: Record<string, string> = {
  keyword: 'text-rose-600 dark:text-rose-400',
  doctag: 'text-rose-600 dark:text-rose-400',
  'template-tag': 'text-rose-600 dark:text-rose-400',
  type: 'text-rose-600 dark:text-rose-400',
  title: 'text-violet-700 dark:text-violet-300',
  section: 'text-violet-700 dark:text-violet-300 font-semibold',
  attr: 'text-blue-700 dark:text-blue-300',
  attribute: 'text-blue-700 dark:text-blue-300',
  literal: 'text-blue-700 dark:text-blue-300',
  number: 'text-blue-700 dark:text-blue-300',
  operator: 'text-blue-700 dark:text-blue-300',
  variable: 'text-blue-700 dark:text-blue-300',
  property: 'text-blue-700 dark:text-blue-300',
  'selector-attr': 'text-blue-700 dark:text-blue-300',
  'selector-class': 'text-blue-700 dark:text-blue-300',
  'selector-id': 'text-blue-700 dark:text-blue-300',
  meta: 'text-blue-700 dark:text-blue-300',
  string: 'text-sky-800 dark:text-sky-200',
  regexp: 'text-sky-800 dark:text-sky-200',
  built_in: 'text-orange-700 dark:text-orange-300',
  symbol: 'text-orange-700 dark:text-orange-300',
  bullet: 'text-orange-700 dark:text-orange-300',
  name: 'text-emerald-700 dark:text-emerald-300',
  tag: 'text-emerald-700 dark:text-emerald-300',
  'selector-tag': 'text-emerald-700 dark:text-emerald-300',
  'selector-pseudo': 'text-emerald-700 dark:text-emerald-300',
  quote: 'text-emerald-700 dark:text-emerald-300',
  comment: 'text-muted-foreground italic',
  code: 'text-muted-foreground',
  addition: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10',
  deletion: 'text-rose-700 dark:text-rose-300 bg-rose-500/10',
  emphasis: 'italic',
  strong: 'font-semibold',
};

const lowlight = createLowlight(languages);

/** What a code block's language name means: the grammar it uses and the name it shows. */
export function codeLanguage(name: string | undefined) {
  if (!name) return undefined;
  return names[name.toLowerCase()];
}

/** Gives each highlighted part its color classes in place of highlight.js's own class names. */
function paint(nodes: ElementContent[]) {
  for (const node of nodes) {
    if (node.type !== 'element') continue;
    const classes = (node as Element).properties.className;
    if (Array.isArray(classes)) {
      const scope = classes
        .map(String)
        .find((name) => name.startsWith('hljs-'))
        ?.slice('hljs-'.length);
      const color = scope ? colors[scope] : undefined;
      node.properties.className = color ? color.split(' ') : [];
    }
    paint(node.children);
  }
}

/**
 * The code as a tree of spans to render, colored by its language (`codeLanguage`); code in a
 * language it does not know, or without one, stays plain text.
 */
export function highlight(code: string, name: string | undefined): Root {
  const known = codeLanguage(name);
  if (!known) return { type: 'root', children: [{ type: 'text', value: code }] };
  const tree = lowlight.highlight(known.language, code);
  paint(tree.children as ElementContent[]);
  return tree;
}
