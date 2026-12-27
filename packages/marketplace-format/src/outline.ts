import { sectionsFor } from './check.js';
import { pageSections, type PageSectionId } from './page-text.js';
import { generatedBlocks } from './provides.js';
import { wordLimits } from './standard.js';

// The outlines of an item's documents. The page text (`marketplace/README.md`) is for someone
// choosing; the package's README is the developer's reference; how-to guides live in the docs.
// The outlines are skeletons with notes as HTML comments, which no reader shows and the page
// check does not count as text.

const note = (text: string) => `<!-- ${text} -->`;

const sectionNotes: Record<PageSectionId, string> = {
  'what-you-get': '',
  'set-it-up':
    'Only what a person has to do: environment variables, an account at another service, a choice for the app, a database step. One paragraph or a short list per step.',
  'how-to-use': 'Two to five steps a person does, in the order they do them, with a picture.',
  configuration: '',
  permissions: 'One line per resource that says why the package needs it.',
  'extend-it':
    'The slots, events and Actions other plugins can use, each with one sentence. Remove the section when there are none.',
  'good-to-know': 'Limits, where data lives, what it does not do.',
  support: 'Where to ask and report problems; the documentation link.',
};

/**
 * The skeleton of a page text for an item: every section of the page outline it needs, with a
 * note on what to write, and the generated blocks that `bitakit marketplace init` and `check`
 * fill from the build. `picture` is the first picture as the listing names it
 * (`screenshots/01-overview-laptop.png`); `caption` what it shows.
 */
export function pageOutline(item: {
  readonly title: string;
  readonly picture?: string;
  readonly caption?: string;
  readonly setup?: boolean;
  readonly settings?: boolean;
  readonly permissions?: boolean;
}): string {
  const lines = [
    `# ${item.title}`,
    '',
    note(
      `What it does and for whom, in two or three sentences. The whole text: ${wordLimits.text.min} to ${wordLimits.text.max} characters. No install commands (the marketplace generates them), no raw HTML, only pictures from screenshots/.`,
    ),
    '',
  ];
  if (item.picture)
    lines.push(`![${item.caption ?? 'What the picture shows'}](${item.picture})`, '');
  for (const id of sectionsFor(item)) {
    const { title } = pageSections.find((section) => section.id === id)!;
    lines.push(`## ${title}`, '');
    if (id === 'what-you-get' || id === 'configuration') {
      const { begin, end } = generatedBlocks[id === 'what-you-get' ? 'provides' : 'configuration'];
      lines.push(begin, end, '');
      if (id === 'configuration')
        lines.push(note('One sentence per setting where the name does not say it.'), '');
    } else lines.push(note(sectionNotes[id]), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * The skeleton of a how-to guide for the docs: a title that names the task, what the reader
 * needs first, numbered steps with complete code, what they see at the end, where to go next.
 */
export function howToOutline(task: string): string {
  return [
    `# ${task}`,
    '',
    note('One sentence: what the reader has at the end.'),
    '',
    '## Before you start',
    '',
    note('What must be there first: the package installed, an account, a value.'),
    '',
    '## Steps',
    '',
    note('Numbered steps, one action each, with the complete file or command.'),
    '',
    '1. ',
    '',
    '## Check the result',
    '',
    note('What the reader sees when it worked, and the first thing to check when it did not.'),
    '',
    '## Next',
    '',
    note('One or two links to the guides that follow.'),
    '',
  ].join('\n');
}

/**
 * The fields a developer sets by hand in `marketplace/listing.json`; everything else is read
 * from `package.json`, the build and npm. A first file holds the title and a summary to rewrite.
 */
export function listingSkeleton(item: { readonly title: string; readonly summary?: string }): {
  title: string;
  summary: string;
} {
  return { title: item.title, summary: item.summary ?? '' };
}
