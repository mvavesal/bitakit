import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { templateManifest } from './template.mjs';

/** Where the presets live: one folder each, beside `src/`, shipped with the generator. */
const root = fileURLToPath(new URL('../presets/', import.meta.url));

/** The names `--preset` accepts: every folder in `presets/` that holds a template manifest. */
export async function presetNames() {
  const names = [];
  for (const entry of await readdir(root, { withFileTypes: true }).catch(() => []))
    if (
      entry.isDirectory() &&
      (await readdir(path.join(root, entry.name))).includes(templateManifest)
    )
      names.push(entry.name);
  return names.sort();
}

/**
 * A preset is a template that comes with the generator: a ready set of plugins and files, chosen
 * by name instead of by folder. Returns the preset's folder; an unknown name fails with the
 * names there are.
 */
export async function presetDirectory(name) {
  const names = await presetNames();
  if (!names.includes(name))
    throw new Error(
      `Unknown preset "${name}". Choose ${names.join(', ') || 'none: this build has no presets'}.`,
    );
  return path.join(root, name);
}
