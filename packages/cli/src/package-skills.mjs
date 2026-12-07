import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { describeBitaKit } from '@bitakit/discovery';
import { bundledSkillFiles, skillPaths, writeSkill } from './agent-skill.mjs';
import { readSkillDefinition, skillFolders } from './skill-source.mjs';

// The agent skills an app's plugins ship (`skills/<name>/SKILL.md`), copied into the app's agent
// folders with the same stamp and the same care for edited copies as BitaKit's own skills.

/**
 * Copies the agent skills of the app at `root` into `.agents/skills/<name>/` and
 * `.claude/skills/<name>/`: those of its installed plugin packages (`dist/skills/` beside the
 * entry, as `bitakit build` ships them) and of its enabled local plugins (`skills/` in the
 * plugin's folder). Each copy is stamped with the release it came with (the package's version;
 * the app's for a local plugin) and its source (the package name, or `plugin:<id>`).
 *
 * Without `update` only missing copies are written. With `update` an unedited copy of the same
 * source is replaced as `writeAppDevelopmentSkills` does; an edited copy, a copy from another
 * source and a folder nobody stamped are always kept. Two sources that ship a skill of the same
 * name install neither and report the clash, so one never replaces the other; a skill named like
 * one of BitaKit's own (`reservedSkillNames`) is refused when it is read.
 *
 * `bitakit init` calls it (with `update` for `--update-agent-files`); the app generator calls it
 * after installing packages. It is never run on a dev start or a build. Returns `{ skills,
 * problems }`: per SKILL.md path the result of `writeSkill` plus `skill` (the name) and `source`;
 * `problems` as `{ file, reason }` (a skill that cannot be read, a clash), which leave the other
 * skills unaffected.
 */
export async function writePackageSkills(root, { update = false } = {}) {
  const problems = [];
  let description;
  try {
    description = await describeBitaKit(root, { packageMetadataOnly: true });
  } catch (error) {
    return {
      skills: [],
      problems: [
        {
          file: root,
          reason: `the agent skills of installed packages were not copied: ${error.message.split('\n')[0]} Run the command again once the packages are installed.`,
        },
      ],
    };
  }
  // Discovery answers real paths; files are reported under `root` as it was given.
  const base = await realpath(root);
  const under = (file) => path.join(root, path.relative(base, file));
  const appVersion = await readFile(path.join(root, 'package.json'), 'utf8')
    .then((text) => JSON.parse(text).version)
    .catch(() => undefined);
  const shown = (file) => path.relative(base, file).split(path.sep).join('/');
  const found = [];
  // A skill that cannot be read is reported on its own; the others of its folder still count.
  const read = async (folder, source, version) => {
    for (const directory of await skillFolders(folder))
      try {
        const skill = await readSkillDefinition(directory, { shown });
        found.push({ ...skill, directory, source, version });
      } catch (error) {
        problems.push({ file: under(path.join(directory, 'SKILL.md')), reason: error.message });
      }
  };
  // Packages first, then local plugins; each `skills/` folder is read once.
  const packageFolders = new Map();
  for (const skill of description.packageSkills ?? [])
    packageFolders.set(path.dirname(skill.directory), skill);
  for (const [folder, skill] of packageFolders)
    await read(folder, skill.package, skill.version ?? '0.0.0');
  for (const plugin of description.plugins.filter((item) => item.enabled))
    await read(path.join(base, plugin.directory, 'skills'), `plugin:${plugin.id}`, appVersion);

  const byName = new Map();
  for (const skill of found) byName.set(skill.name, [...(byName.get(skill.name) ?? []), skill]);
  const skills = [];
  for (const [name, sources] of byName) {
    if (sources.length > 1) {
      const names = sources.map((skill) => skill.source).join(' and ');
      for (const target of skillPaths(name))
        problems.push({
          file: path.join(root, target),
          reason: `the skill "${name}" comes from ${names}; neither is copied. Keep one of the packages, or rename the skill in one of them.`,
        });
      continue;
    }
    const [skill] = sources;
    const files = await bundledSkillFiles(skill.directory);
    for (const result of await writeSkill(root, name, files, {
      update,
      version: skill.version ?? '0.0.0',
      source: skill.source,
    }))
      skills.push({ ...result, skill: name, source: skill.source, shipped: skill.version });
  }
  return { skills, problems };
}
