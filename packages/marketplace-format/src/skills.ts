import { z } from 'zod';

// Agent skills a plugin package ships for coding agents, in the open Agent Skills format: a
// folder `skills/<name>/` with a `SKILL.md` whose YAML frontmatter names the skill and says when
// to use it, plus the reference files it links. `bitakit build` ships the folder in `dist/skills/`
// and `bitakit init --update-agent-files` copies it into an app's `.agents/skills/<name>/` and
// `.claude/skills/<name>/`.

/** The longest skill name and description the Agent Skills format allows. */
export const skillLimits = Object.freeze({ name: 64, description: 1024 });

/**
 * A skill's name as the Agent Skills format spells it: lowercase letters, digits and single
 * hyphens between them, at most 64 characters. It is also the name of the skill's folder.
 */
export const skillNameSchema = z
  .string()
  .max(skillLimits.name, `A skill name has at most ${skillLimits.name} characters.`)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'A skill name uses lowercase letters, digits and single hyphens between them (acme-billing).',
  );

/**
 * The frontmatter of a `SKILL.md` as far as BitaKit reads it: `name` and `description`. Other
 * fields of the format (`license`, `metadata`, ...) pass through unread.
 */
export const skillFrontmatterSchema = z
  .object({
    name: skillNameSchema,
    description: z
      .string()
      .trim()
      .min(1, 'The description says what the skill does and when an agent should use it.')
      .max(
        skillLimits.description,
        `A description has at most ${skillLimits.description} characters.`,
      ),
  })
  .passthrough();
export type SkillFrontmatter = z.output<typeof skillFrontmatterSchema>;

/**
 * The names BitaKit installs its own skills under. A package's skill never takes one of them,
 * so it can never replace the skill BitaKit keeps up to date.
 */
export const reservedSkillNames = Object.freeze([
  'bitakit-app-development',
  'bitakit-plugin-publishing',
] as const);
