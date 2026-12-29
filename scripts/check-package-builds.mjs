#!/usr/bin/env node
// A published package that ships `dist` must build it before npm packs it, or its tarball has
// nothing to import (@bitakit/orpc and @bitakit/mcp 0.3.1). The release Pack job runs the root
// `build:actions` script and then packs every package, so a package is covered when that script
// builds it or when its own `prepack` runs its build.
//
// A build also reads the dist of the @bitakit packages it depends on, and the Pack job packs in an
// order of its own: every such dependency must already be built by `build:actions`, and inside
// that script before the package that needs it (@bitakit/workflows 0.3.2 needed integrations,
// billing 0.3.2 plans, email-designer 0.3.2 property-inspector – each failed only in Pack).
//
// And a package that `build:actions` builds must not build again when it is packed: a build takes
// its `dist` away first, and Pack packs several packages at the same time, so a package that builds
// against it finds nothing there (@bitakit/workflows 0.3.9 released together with jobs 0.3.4).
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
const order = [...released];
const manifests = [];
for (const name of await readdir(path.join(root, 'packages'))) {
  const manifest = JSON.parse(
    await readFile(path.join(root, 'packages', name, 'package.json'), 'utf8').catch(() => 'null'),
  );
  if (manifest) manifests.push(manifest);
}
const shipsDist = new Set(
  manifests.filter((manifest) => manifest.files?.includes('dist')).map(({ name }) => name),
);
const problems = [];
let checked = 0;
for (const manifest of manifests) {
  if (manifest.private || !shipsDist.has(manifest.name)) continue;
  checked += 1;
  const at = order.indexOf(manifest.name);
  const needs = Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  }).filter((name) => name !== manifest.name && shipsDist.has(name));
  for (const name of needs) {
    const built = order.indexOf(name);
    if (built < 0)
      problems.push(
        `${manifest.name} builds against ${name}, which build:actions does not build. Add it to build:actions.`,
      );
    else if (at >= 0 && built > at)
      problems.push(
        `${manifest.name} builds against ${name}, which build:actions builds later. Move ${name} before it.`,
      );
  }
  const buildsWhenPacked = /\bnpm run build\b/.test(manifest.scripts?.prepack ?? '');
  if (!manifest.scripts?.build)
    problems.push(`${manifest.name} ships dist but has no build script.`);
  else if (buildsWhenPacked && released.has(manifest.name))
    problems.push(
      `${manifest.name} is built by build:actions and again while it is packed, when others read its dist. Remove "prepack" from its package.json.`,
    );
  else if (!buildsWhenPacked && !released.has(manifest.name))
    problems.push(
      `${manifest.name} ships dist that nothing builds before packing. Add "prepack": "npm run build" to its package.json.`,
    );
}

if (problems.length) {
  console.error(`Package builds:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`Package builds: ${checked} packages that ship dist build it before packing.`);
