import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateData, generatedFolder } from './generate.mjs';

/**
 * Generates for the project at `root` and answers the folder of the joined schema. In an app it
 * runs BitaKit's generation, which runs this package's step over every module in the build. In a
 * plugin package (`bitakit.plugin` in package.json) it joins the package's own `src/server/models`,
 * so the package's code is typed against its own tables.
 */
export async function generateProject(root) {
  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (manifest.bitakit?.plugin) {
    const directory = path.join(root, 'src');
    const id = manifest.bitakit.id ?? manifest.name;
    await generateData({ root, directory, modules: [{ id, directory }] });
    return path.join(directory, generatedFolder);
  }
  let discovery;
  try {
    discovery = createRequire(path.join(root, 'package.json')).resolve('@bitakit/discovery');
  } catch {
    throw new Error('Install @bitakit/discovery (or @bitakit/cli) in this project first.');
  }
  const { generateBitaKit, loadDiscoveryConfig } = await import(pathToFileURL(discovery).href);
  await generateBitaKit(root, { quiet: true });
  const { config } = await loadDiscoveryConfig(root);
  return path.resolve(root, config.directory ?? './src', generatedFolder);
}
