import { findingCatalog, type FindingLevel } from './check.js';
import { skillSources } from './guide-texts.js';

// The publishing guide: how to build a plugin package's marketplace page and hand it in. The
// texts live once, as the Markdown files of the `bitakit-plugin-publishing` skill in this
// package's `skill/` folder. `@bitakit/cli` writes them into a plugin package as an agent skill;
// a marketplace's MCP server answers them by topic. The list of checks is made from the page
// check's own catalog, so the guide cannot name a finding the check does not have.

/** The skill's folder name under `.agents/skills` and `.claude/skills`. */
export const publishingSkillName = 'bitakit-plugin-publishing';

const levelLabels: Record<FindingLevel, string> = {
  error: 'Errors: the hand-in is refused',
  standard: 'Standard: the bar of a good page',
  tip: 'Tips',
  note: 'Notes',
};

/** `references/checks.md`: every finding of the page check by name, with its fix. */
export function checksGuide(): string {
  const lines = [
    '# The page check: every finding and its fix',
    '',
    '`npx bitakit marketplace check` lists what the page still lacks. `--json` answers',
    '`{ ready, findings: [{ name, level, message, fix, files }] }`; the exit code is 0 when no',
    'error and no standard finding is left. Fix by name, run it again, repeat until `ready`.',
    'Tips and notes never stand in the way.',
  ];
  for (const level of ['error', 'standard', 'tip', 'note'] as const) {
    const entries = Object.entries(findingCatalog).filter(([, info]) => info.level === level);
    if (!entries.length) continue;
    lines.push(
      '',
      `## ${levelLabels[level]}`,
      '',
      '| Finding | What it means | Fix |',
      '| --- | --- | --- |',
    );
    for (const [name, info] of entries)
      lines.push(`| \`${name}\` | ${info.about} | ${info.fix} |`.replaceAll('\n', ' '));
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The skill's files as `[path, content]` pairs sorted by path: `SKILL.md` and its
 * `references/`, the check list included. This is what an installed copy holds.
 */
export const publishingSkillFiles: readonly (readonly [string, string])[] = Object.freeze(
  [...Object.entries(skillSources), ['references/checks.md', checksGuide()] as [string, string]]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map((entry) => Object.freeze(entry)),
);

/** A Markdown file without its frontmatter. */
const body = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n+/, '');
const titleOf = (text: string, fallback: string) =>
  /^#\s+(.+)$/m.exec(body(text))?.[1]?.trim() ?? fallback;

/**
 * The guide by topic, for tools without a skill folder (an MCP server's guide tool): `overview`
 * is the skill's own text, every other topic one of its references.
 */
export const guideTopics: Readonly<
  Record<string, { readonly title: string; readonly text: string }>
> = Object.freeze(
  Object.fromEntries(
    publishingSkillFiles.map(([path, content]) => {
      const topic =
        path === 'SKILL.md' ? 'overview' : path.replace(/^references\//, '').replace(/\.md$/, '');
      return [topic, Object.freeze({ title: titleOf(content, topic), text: body(content) })];
    }),
  ),
);

/** The topics, `overview` first. */
export const guideTopicNames: readonly string[] = Object.freeze(
  Object.keys(guideTopics).sort((a, b) =>
    a === 'overview' ? -1 : b === 'overview' ? 1 : a < b ? -1 : 1,
  ),
);
