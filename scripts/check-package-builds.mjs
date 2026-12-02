#!/usr/bin/env node
// A published package that ships `dist` must build it before npm packs it, or its tarball has
// nothing to import (@bitakit/orpc and @bitakit/mcp 0.3.1). The release Pack job runs the root
// `build:actions` script and then packs every package, so a package is covered when that script
// builds it or when its own `prepack` runs its build.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const { scripts } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const release = await readFile(path.join(root, '.github/workflows/release.yml'), 'utf8');

/** Workspaces a root script builds, following its `npm run <script>` steps. */
function builtBy(script, seen = new Set()) {
  const built = new Set();
  if (seen.has(script)) return built;
  seen.add(script);
  for (const step of (scripts[script] ?? '').split('&&').map((step) => step.trim())) {
    const workspace = step.match(/^npm run build --workspace (\S+)$/)?.[1];
    const nested = step.match(/^npm run (\S+)$/)?.[1];
    if (workspace) built.add(workspace);
    else if (nested) for (const name of builtBy(nested, seen)) built.add(name);
  }
  return built;
}

// Counts only while the release workflow still runs it before packing.
const released = /^\s*- run: npm run build:actions$/m.test(release)
  ? builtBy('build:actions')
  : new Set();
const problems = [];
let checked = 0;
for (const name of await readdir(path.join(root, 'packages'))) {
  const manifest = JSON.parse(
    await readFile(path.join(root, 'packages', name, 'package.json'), 'utf8').catch(() => 'null'),
  );
  if (!manifest || manifest.private || !manifest.files?.includes('dist')) continue;
  checked += 1;
  if (!manifest.scripts?.build)
    problems.push(`${manifest.name} ships dist but has no build script.`);
  else if (
    !/\bnpm run build\b/.test(manifest.scripts.prepack ?? '') &&
    !released.has(manifest.name)
  )
    problems.push(
      `${manifest.name} ships dist that nothing builds before packing. Add "prepack": "npm run build" to its package.json.`,
    );
}

if (problems.length) {
  console.error(`Package builds:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`Package builds: ${checked} packages that ship dist build it before packing.`);
