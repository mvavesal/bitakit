#!/usr/bin/env node
// A plugin package whose services require another plugin's service (`requires: ['jobs.queue']`)
// names that plugin in `bitakit.dependencies`: the app's discovery gives the plugin that
// dependency, and the marketplace shows it as what the package needs. `data.*` and other
// contracts the app provides are not plugins and are not listed.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifests = [];
for (const name of await readdir(path.join(root, 'packages'))) {
  const text = await readFile(path.join(root, 'packages', name, 'package.json'), 'utf8').catch(
    () => null,
  );
  if (text) manifests.push({ folder: name, manifest: JSON.parse(text) });
}
const pluginIds = new Set(
  manifests
    .filter(({ manifest }) => manifest.bitakit?.plugin)
    .map(({ manifest }) => manifest.bitakit.id),
);

async function sources(folder) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    const at = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await sources(at)));
    else if (/\.(m?[jt]sx?)$/.test(entry.name)) found.push(at);
  }
  return found;
}

const problems = [];
let checked = 0;
for (const { folder, manifest } of manifests) {
  const own = manifest.bitakit?.id;
  if (!manifest.bitakit?.plugin || manifest.private) continue;
  checked += 1;
  const required = new Set();
  for (const file of await sources(path.join(root, 'packages', folder, 'src')))
    for (const list of (await readFile(file, 'utf8')).matchAll(/requires:\s*\[([^\]]*)\]/g))
      for (const [, id] of list[1].matchAll(/['"]([a-z][a-z0-9-]*)\.[A-Za-z0-9.-]+['"]/g))
        if (id !== own && pluginIds.has(id)) required.add(id);
  const declared = new Set(manifest.bitakit.dependencies ?? []);
  for (const id of required)
    if (!declared.has(id))
      problems.push(
        `${manifest.name} requires the plugin "${id}": add it to bitakit.dependencies.`,
      );
  for (const id of declared)
    if (!pluginIds.has(id) && !id.startsWith('@'))
      problems.push(
        `${manifest.name} names "${id}" in bitakit.dependencies, which is no plugin here.`,
      );
}

if (problems.length) {
  console.error(`Plugin dependencies:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`Plugin dependencies: ${checked} plugin packages name every plugin they require.`);
