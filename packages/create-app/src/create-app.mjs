import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execa } from 'execa';
import validateName from 'validate-npm-package-name';
import { sampleFiles } from '@bitakit/cli';
import { resolveFeatures, defaultFeatures } from './features.mjs';
import { next } from './adapters/next.mjs';
import { tanstack } from './adapters/tanstack.mjs';
import { createPluginPackage } from './plugin-package.mjs';
import { writeProjectFiles } from './project-files.mjs';
import { createInExistingFolder, existingFolder, failUnchanged } from './existing-folder.mjs';
import { detectPackageManager, packageManagers } from './package-manager.mjs';
import { applyTemplate, readTemplate, templateMismatch } from './template.mjs';
import { createStarterApp } from './starter.mjs';

export const adapters = { next, tanstack };

/**
 * Resolves the options into a plan. The destination is a new directory, or an existing folder
 * that holds only version control, editor and agent files (`existing` lists them); anything else,
 * including a symbolic link, is refused, so the generator never edits an existing project.
 * `options.starter` is a marketplace starter as `readStarterItem` answers it: the project is
 * then that complete app, and the framework, features, sample and template do not apply.
 */
export async function planProject(directory, options = {}) {
  const target = path.resolve(directory);
  const name = path.basename(target);
  const existing = await existingFolder(target);
  const validation = validateName(name);
  if (!validation.validForNewPackages) {
    const reasons = [...(validation.errors ?? []), ...(validation.warnings ?? [])];
    throw new Error(
      existing
        ? `Invalid project name "${name}": ${reasons.join('; ')}. The package name comes from the folder name; rename the folder or choose a new directory.`
        : `Invalid project name: ${reasons.join('; ')}.`,
    );
  }
  const type = options.type ?? 'app';
  if (!['app', 'plugin'].includes(type))
    throw new Error(`Unknown project type: ${type}. Use app or plugin.`);
  const framework = options.framework ?? 'next';
  if (!Object.hasOwn(adapters, framework))
    throw new Error(
      `Unsupported framework: ${framework}. Available: ${Object.keys(adapters).join(', ')}.`,
    );
  // A plugin package's playground is a full app with the App Shell.
  const features = resolveFeatures(
    type === 'plugin' ? defaultFeatures : (options.features ?? defaultFeatures),
  );
  const packageManager = options.packageManager ?? detectPackageManager();
  if (!packageManagers.includes(packageManager))
    throw new Error(
      `Unknown package manager: ${packageManager}. Use ${packageManagers.join(', ')}.`,
    );
  // A plugin package is an npm workspace (package and playground) with npm overrides.
  if (type === 'plugin' && options.packageManager && packageManager !== 'npm')
    throw new Error('A plugin package uses npm workspaces; create it with npm.');
  if (options.starter && type === 'plugin')
    throw new Error('A starter is a complete app; it cannot be combined with --plugin.');
  if (options.starter && options.template)
    throw new Error('A starter is a complete app; it cannot be combined with --template.');
  // A template is read and checked here, so a template that does not fit stops before anything is written.
  if (options.template && type === 'plugin')
    throw new Error('A template starts an app; it cannot be combined with --plugin.');
  const template = options.template
    ? await readTemplate(
        typeof options.template === 'string' ? options.template : options.template.directory,
      )
    : undefined;
  const mismatch = template && templateMismatch(template, { framework, features });
  if (mismatch) throw new Error(mismatch);
  return {
    type,
    target,
    name,
    framework,
    features,
    packageManager: type === 'plugin' ? 'npm' : packageManager,
    sample: type === 'app' && !options.starter && !!options.sample,
    template,
    starter: options.starter,
    install: options.install !== false,
    existing,
  };
}

/**
 * Creates an app or a standalone plugin package, in a new directory or an existing folder.
 * Resolves to the target and, for an existing folder, the generated paths left out because the
 * user's own version stays (`kept`). An error raised before anything was written to the
 * destination has `targetUnchanged: true`.
 */
export async function createProject(plan, options = {}) {
  const run =
    options.run ??
    ((command, args, cwd) =>
      execa(command, args, {
        cwd,
        stdio: 'inherit',
        env: { TANSTACK_CLI_TELEMETRY_DISABLED: '1' },
      }));
  // Repeat the destination check immediately before anything is written.
  const { existing } = await planProject(plan.target, plan).catch(failUnchanged);
  const create = (overrides) =>
    plan.type === 'plugin'
      ? createPluginPackage({ ...plan, ...overrides }, { ...options, run, createApp })
      : plan.starter
        ? createStarterApp({ ...plan, ...overrides }, { ...options, run, useLocalPackages })
        : createApp({ ...plan, ...overrides }, { ...options, run });
  if (!existing) {
    await mkdir(path.dirname(plan.target), { recursive: true });
    return { target: await create({}), kept: [] };
  }
  const kept = await createInExistingFolder(plan.target, (staged) =>
    create({ target: staged, install: false }),
  );
  // Installing runs once the project is in place, so a failed install leaves it there to inspect.
  if (plan.install) await run(plan.packageManager, ['install'], plan.target);
  return { target: plan.target, kept };
}

/** Native framework files first, then only the selected BitaKit composition. */
export async function createApp(plan, { run, packagesDir, install = plan.install } = {}) {
  const adapter = adapters[plan.framework];
  await adapter.scaffold(plan, run);
  await adapter.configure(plan);
  if (plan.sample)
    await writeProjectFiles(
      path.join(plan.target, 'src/plugins'),
      sampleFiles({
        navigationSlot: plan.features.includes('shell') ? 'shell.navigation' : undefined,
      }),
    );
  // The template comes last, so its files win over the generator's starter files and the sample.
  if (plan.template) await applyTemplate(plan.target, plan.template);
  if (packagesDir) await useLocalPackages(plan.target, packagesDir);
  if (install) await run(plan.packageManager, ['install'], plan.target);
  return plan.target;
}

/**
 * npm tarballs allow isolated verification before packages are published. Every @bitakit
 * dependency, including transitive ones, resolves to the matching archive.
 */
export async function useLocalPackages(target, directory) {
  const source = path.resolve(directory);
  const files = await readdir(source);
  const manifestPath = path.join(target, 'package.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const overrides = {};
  for (const file of files.filter((file) => file.startsWith('bitakit-') && file.endsWith('.tgz'))) {
    const match = /^bitakit-(.+)-(\d+\.\d+\.\d+(?:-[\w.-]+)?)\.tgz$/.exec(file);
    if (match) {
      const name = `@bitakit/${match[1]}`;
      if (overrides[name])
        throw new Error(`Multiple tarballs for ${name}; keep one version in ${source}.`);
      overrides[name] = `file:${path.join(source, file)}`;
    }
  }
  for (const field of ['dependencies', 'devDependencies'])
    for (const name of Object.keys(manifest[field] ?? {}).filter((name) =>
      name.startsWith('@bitakit/'),
    )) {
      if (!overrides[name])
        throw new Error(
          `Missing npm tarball for ${name} in ${source}. Files were generated; installation has not started.`,
        );
      manifest[field][name] = overrides[name];
    }
  // npm and Bun read `overrides`, Yarn reads `resolutions`, pnpm reads `pnpm.overrides`.
  manifest.overrides = { ...manifest.overrides, ...overrides };
  manifest.resolutions = { ...manifest.resolutions, ...overrides };
  manifest.pnpm = { ...manifest.pnpm, overrides: { ...manifest.pnpm?.overrides, ...overrides } };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
