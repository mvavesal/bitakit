#!/usr/bin/env node
// Every plugin package's build record of its permissions (`dist/plugin.permissions.json`) reads
// the access of each server operation: the marketplace shows it beside the package. The build
// reads only what the action file writes as literals, so an operation whose permission is named
// through a constant from another file ends up in `unresolved`. Runs after the packages are built.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const problems = [];
let records = 0;
for (const name of (await readdir(path.join(root, 'packages'))).sort()) {
  const text = await readFile(
    path.join(root, 'packages', name, 'dist', 'plugin.permissions.json'),
    'utf8',
  ).catch(() => null);
  if (!text) continue;
  records += 1;
  for (const file of JSON.parse(text).unresolved ?? []) problems.push(`packages/${name}: ${file}`);
}
if (problems.length) {
  console.error(
    'The build could not read the access of these files; write it as a literal in the file, ' +
      "for example `access: { permission: { workflows: ['manage'] } }`:\n" +
      problems.map((problem) => `  ${problem}`).join('\n'),
  );
  process.exit(1);
}
if (!records) {
  console.error('No permission records found: build the packages first.');
  process.exit(1);
}
console.log(`${records} permission records read every operation's access.`);
