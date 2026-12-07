import { readFile } from 'node:fs/promises';

/**
 * Reads the theme files of one owner for Shell's theme catalog: the app (`src/themes/`), a plugin
 * folder (`themes/<id>.json`) or an installed plugin package (`dist/themes/`, which `bitakit build`
 * copies from the package's `src/themes/`). Discovery checks only what it needs to place a theme:
 * JSON whose `id` and `name` are non-empty strings, each `id` once per owner. Shell validates the
 * tokens when it starts. Files are read in name order; other files than `.json` are skipped.
 *
 * Throws an error that names the file as `shown(file)` gives it, with `label` as its noun
 * (`Invalid app theme src/themes/ocean.json: …`), so a broken file stops generation, not the
 * running app.
 */
export async function readThemeFiles(files, { shown = (file) => file, label = 'theme' } = {}) {
  const themes = [];
  const seen = new Map();
  for (const file of files.filter((item) => item.endsWith('.json')).sort()) {
    let theme;
    try {
      theme = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      throw new Error(`Invalid ${label} ${shown(file)}: ${error.message}`);
    }
    const text = (value) => typeof value === 'string' && value.length > 0;
    if (!theme || typeof theme !== 'object' || Array.isArray(theme) || !text(theme.id))
      throw new Error(
        `Invalid ${label} ${shown(file)}: a theme file is a JSON object with a non-empty "id" and "name".`,
      );
    if (!text(theme.name))
      throw new Error(`Invalid ${label} ${shown(file)}: "name" must be a non-empty string.`);
    if (seen.has(theme.id))
      throw new Error(
        `Theme id "${theme.id}" is used twice: ${seen.get(theme.id)} and ${shown(file)}. Give each theme its own id.`,
      );
    seen.set(theme.id, shown(file));
    themes.push(theme);
  }
  return themes;
}
