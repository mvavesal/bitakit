// node scripts/permission-record.mjs <package folder> <plugin id>
//
// Writes dist/plugin.permissions.json for a plugin package `bitakit build` does not build: one
// whose bitakit.plugin entry is written by hand, or one apps compose themselves (no bitakit
// manifest). The marketplace reads this record to show what a package adds to an app's roles and
// what its operations check.
//
// Such a package declares no permissions and has no server operations; this script checks that
// in its sources and writes the record that says so. It stops with an error instead when it finds
// a `definePermissions` call or a server Action, because then the record would hide them: such a
// package needs `bitakit build`, which reads them.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [folder, pluginId] = process.argv.slice(2);
if (!folder || !pluginId)
  throw new Error('Usage: permission-record.mjs <package folder> <plugin id>');
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'packages', folder);

async function sources(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await sources(file)));
    else if (/\.(c|m)?tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) files.push(file);
  }
  return files;
}

const found = [];
for (const file of await sources(path.join(root, 'src'))) {
  const text = await readFile(file, 'utf8');
  const relative = path.relative(root, file);
  if (/\bdefinePermissions\s*\(/.test(text)) found.push(`${relative} declares permissions`);
  if (/from\s+['"]@bitakit\/core\/server['"]/.test(text) && /\bdefineAction\s*\(/.test(text))
    found.push(`${relative} defines a server Action`);
}
if (found.length)
  throw new Error(
    `${folder}: ${found.join('; ')}. Record its permissions with bitakit build instead.`,
  );

await writeFile(
  path.join(root, 'dist/plugin.permissions.json'),
  JSON.stringify({ version: 1, pluginId, declares: {}, operations: [], unresolved: [] }, null, 2) +
    '\n',
);
