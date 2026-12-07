import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { reservedSkillNames, skillFrontmatterSchema } from '@bitakit/marketplace-format';

// Agent skills a plugin ships (`skills/<name>/SKILL.md` and the files it links), in the open
// Agent Skills format. Read for the build (which ships them in `dist/skills/`), the provides
// record and the copy into an app's agent folders; never run.

const frontmatter = /^---\n([\s\S]*?)\n---(?:\n|$)/;

/**
 * The `name` and `description` of the skill in `directory`, read from its `SKILL.md` frontmatter
 * with the YAML parser. Throws an error that names the file as `shown(file)` gives it when the
 * file has no frontmatter, the frontmatter is not the format's (`skillFrontmatterSchema`), the
 * name differs from the folder's, the name is one of BitaKit's own skills (`reservedSkillNames`),
 * or the frontmatter has `metadata`: BitaKit writes its install stamp there when it copies the
 * skill into an app, and a second `metadata` map would make the frontmatter invalid YAML.
 */
export async function readSkillDefinition(directory, { shown = (file) => file } = {}) {
  const file = path.join(directory, 'SKILL.md');
  const invalid = (reason) => new Error(`Invalid skill ${shown(file)}: ${reason}`);
  const head = frontmatter.exec((await readFile(file, 'utf8')).replaceAll('\r\n', '\n'));
  if (!head)
    throw invalid(
      'SKILL.md starts with YAML frontmatter between two "---" lines that holds name and description.',
    );
  let data;
  try {
    data = parse(head[1]);
  } catch (error) {
    throw invalid(error.message);
  }
  const result = skillFrontmatterSchema.safeParse(data ?? {});
  if (!result.success)
    throw invalid(
      result.error.issues
        .map((issue) => `${issue.path.join('.') || 'frontmatter'}: ${issue.message}`)
        .join('; '),
    );
  const { name, description } = result.data;
  const folder = path.basename(directory);
  if (name !== folder) throw invalid(`the name "${name}" must be its folder's name, "${folder}".`);
  if (reservedSkillNames.includes(name))
    throw invalid(`"${name}" is the name of a skill BitaKit installs itself; choose another.`);
  if ('metadata' in result.data)
    throw invalid(
      'remove "metadata": BitaKit records its install stamp there when it copies the skill into an app.',
    );
  return { name, description };
}

/** The folders of a `skills/` folder that hold a `SKILL.md`, in name order; none when missing. */
export async function skillFolders(folder) {
  const entries = await readdir(folder, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  });
  const folders = [];
  for (const entry of entries
    .filter((item) => item.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const directory = path.join(folder, entry.name);
    const hasSkill = await readFile(path.join(directory, 'SKILL.md')).then(
      () => true,
      () => false,
    );
    if (hasSkill) folders.push(directory);
  }
  return folders;
}

/**
 * The skills of one `skills/` folder as `{ name, description, directory }`, in name order
 * (`readSkillDefinition` checks each and throws for the first that is invalid).
 */
export async function readSkillFolder(folder, options) {
  const skills = [];
  for (const directory of await skillFolders(folder))
    skills.push({ ...(await readSkillDefinition(directory, options)), directory });
  return skills;
}
