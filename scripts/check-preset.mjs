#!/usr/bin/env node
// The preset "saas" of @bitakit/create-app and the test app `apps/data-preview` are the same
// base: the test app is the preset plus demo plugins, and it is where the preset is proven to
// run. Every file of the preset must be in the test app unchanged, except the pages the test app
// fills with its demos. A change to one side that the other does not get fails here.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const preset = path.join(root, 'packages/create-app/presets/saas');
const app = path.join(root, 'apps/data-preview');
/** Files the test app replaces with its own on purpose. */
const own = new Set(['src/app/(app)/page.tsx']);

async function files(directory, prefix = '') {
  const found = [];
  for (const entry of await readdir(path.join(directory, prefix), { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) found.push(...(await files(directory, relative)));
    else if (relative !== 'bitakit.template.json') found.push(relative);
  }
  return found.sort();
}

const problems = [];
const checked = (await files(preset)).filter((file) => !own.has(file));
for (const file of checked) {
  const [a, b] = await Promise.all(
    [preset, app].map((side) => readFile(path.join(side, file), 'utf8').catch(() => undefined)),
  );
  if (b === undefined) problems.push(`apps/data-preview has no ${file}.`);
  else if (a !== b) problems.push(`${file} differs between the preset and apps/data-preview.`);
}
const manifest = JSON.parse(await readFile(path.join(preset, 'bitakit.template.json'), 'utf8'));
const used = JSON.parse(await readFile(path.join(app, 'package.json'), 'utf8'));
for (const field of ['dependencies', 'devDependencies'])
  for (const name of Object.keys(manifest[field] ?? {}))
    if (!used.dependencies?.[name] && !used.devDependencies?.[name])
      problems.push(`apps/data-preview does not install ${name}, which the preset adds.`);

if (problems.length) {
  console.error(problems.join('\n'));
  console.error('\nCopy the change to the other side: the test app is where the preset is proven.');
  process.exit(1);
}
console.log(`Preset "saas": ${checked.length} files are the same in apps/data-preview.`);
