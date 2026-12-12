#!/usr/bin/env node
// Rule 1 of the sign-in clean-up: a neutral package never imports a sign-in engine. Every package in
// this repository is neutral; an engine's adapter and screens live in bitakit-integrations
// (@bitakit/better-auth, @bitakit/better-auth-ui). Apps (apps/*) choose an engine and may import it.
// Packages ask BitaKit's contracts instead: requestContext, organizationPeople, organizationKeys,
// organizationBackend.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const engineName = /^(better-auth|@better-auth(-ui)?\/.+|@bitakit\/better-auth(-ui)?)$/;
const engineImport =
  /(?:from\s+|import\s*\(\s*|require\(\s*)['"](?:better-auth|@better-auth(?:-ui)?\/[a-z-]+|@bitakit\/better-auth(?:-ui)?)(?:\/[^'"]*)?['"]/;

async function sources(folder) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    const at = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await sources(at)));
    else if (/\.(m?[jt]sx?|cjs)$/.test(entry.name)) found.push(at);
  }
  return found;
}

const problems = [];
let checked = 0;
for (const name of await readdir(path.join(root, 'packages'))) {
  const folder = path.join(root, 'packages', name);
  const manifest = JSON.parse(
    await readFile(path.join(folder, 'package.json'), 'utf8').catch(() => 'null'),
  );
  if (!manifest) continue;
  checked += 1;
  const dependencies = Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
    ...manifest.optionalDependencies,
  });
  for (const dependency of dependencies.filter((dependency) => engineName.test(dependency)))
    problems.push(`${manifest.name} depends on the sign-in engine ${dependency}.`);
  for (const file of await sources(path.join(folder, 'src')))
    if (engineImport.test(await readFile(file, 'utf8')))
      problems.push(`${path.relative(root, file)} imports a sign-in engine.`);
}

if (problems.length) {
  console.error(
    `Sign-in engines (a package asks a contract instead):\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
  );
  process.exit(1);
}
console.log(`Sign-in engines: none of ${checked} packages imports one.`);
