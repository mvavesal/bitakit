import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execa } from 'execa';
import validateName from 'validate-npm-package-name';
import {
  applyTemplate,
  packagePluginId,
  readTemplate,
  reservedPluginNames,
  sampleFiles,
  templateMismatch,
  validateName as validatePluginId,
  writePackageSkills,
} from '@bitakit/cli';
import { resolveFeatures, defaultFeatures } from './features.mjs';
import { next } from './adapters/next.mjs';
import { tanstack } from './adapters/tanstack.mjs';
import { skillNameSchema } from '@bitakit/marketplace-format';
import { createPluginPackage, pluginSorts } from './plugin-package.mjs';
import { writeProjectFiles } from './project-files.mjs';
import { createInExistingFolder, existingFolder, failUnchanged } from './existing-folder.mjs';
import { detectPackageManager, packageManagers } from './package-manager.mjs';
import { presetDirectory } from './presets.mjs';
import { createStarterApp } from './starter.mjs';
import { addItemPackages, chooseItems, itemFeatures, setUpItems } from './items.mjs';

export const adapters = { next, tanstack };

/** What only a plugin package takes: its npm name and the words of its `package.json`. */
const packageOptions = ['name', 'summary', 'repository', 'homepage'];

/**
 * Resolves the options into a plan. The destination is a new directory, or an existing folder
 * that holds only version control, editor and agent files (`existing` lists them); anything else,
 * including a symbolic link, is refused, so the generator never edits an existing project.
 * `options.starter` is a marketplace starter as `readStarterItem` answers it: the project is
 * then that complete app, and the framework, features, sample and template do not apply.
 * `options.items` are marketplace items as `readItems` answers them (`--with`): their packages
 * are added to the generator's own app, and the features they are or need are added to the plan.
 *
 * A plugin package may be named apart from its folder (`options.name`, such as
 * `@acme/price-badge`) and described (`summary`, `repository`, `homepage`; nothing is written
 * for one that is not given). Its plugin ID follows from the name (`pluginId`) and is refused
 * where `bitakit add plugin` refuses it: a name that is no plugin name, or one of the paths
 * apps own.
 */
export async function planProject(directory, options = {}) {
  const target = path.resolve(directory);
  const folder = path.basename(target);
  const existing = await existingFolder(target);
  const type = options.type ?? 'app';
  if (!['app', 'plugin'].includes(type))
    throw new Error(`Unknown project type: ${type}. Use app or plugin.`);
  // A plan is planned again right before writing; an app's own name is its folder's.
  const given = packageOptions.filter(
    (option) => options[option] !== undefined && !(option === 'name' && options.name === folder),
  );
  if (type !== 'plugin' && given.length)
    throw new Error(
      `--${given[0]} describes a plugin package; use it with --plugin.${given[0] === 'name' ? ' An app takes its name from its folder.' : ''}`,
    );
  const named = type === 'plugin' && options.name !== undefined && options.name !== folder;
  const name = named ? options.name : folder;
  const validation = validateName(name);
  if (!validation.validForNewPackages) {
    const reasons = [...(validation.errors ?? []), ...(validation.warnings ?? [])];
    throw new Error(
      named
        ? `Invalid package name "${name}": ${reasons.join('; ')}.`
        : existing
          ? `Invalid project name "${name}": ${reasons.join('; ')}. The package name comes from the folder name; rename the folder or choose a new directory.`
          : `Invalid project name: ${reasons.join('; ')}.`,
    );
  }
  const pluginId = type === 'plugin' ? pluginIdOf(name) : undefined;
  const sort = type === 'plugin' ? pluginSortOf(options.sort, pluginId) : undefined;
  if (type !== 'plugin' && options.sort !== undefined)
    throw new Error(`--plugin ${options.sort} creates a plugin package; it cannot make an app.`);
  const framework = options.framework ?? 'next';
  if (!Object.hasOwn(adapters, framework))
    throw new Error(
      `Unsupported framework: ${framework}. Available: ${Object.keys(adapters).join(', ')}.`,
    );
  const items = options.items ?? [];
  if (items.length && type === 'plugin')
    throw new Error(
      '--with adds marketplace items to an app; it cannot be combined with --plugin.',
    );
  if (items.length && options.starter)
    throw new Error('A starter is a complete app; it cannot be combined with --with.');
  // A plugin package's playground is a full app with the App Shell. An item brings the feature
  // it is or needs: an app layout needs the Shell, whatever --features says.
  const features = resolveFeatures(
    type === 'plugin'
      ? defaultFeatures
      : [...(options.features ?? defaultFeatures), ...itemFeatures(items)],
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
  if (options.starter && (options.template || options.preset))
    throw new Error(
      `A starter is a complete app; it cannot be combined with ${options.preset ? '--preset' : '--template'}.`,
    );
  if (options.preset && options.template)
    throw new Error(
      'A preset is a template that comes with the generator: choose --preset or --template, not both.',
    );
  if (options.preset && type === 'plugin')
    throw new Error('A preset starts an app; it cannot be combined with --plugin.');
  // A template is read and checked here, so a template that does not fit stops before anything is written.
  if (options.template && type === 'plugin')
    throw new Error('A template starts an app; it cannot be combined with --plugin.');
  const template = options.preset
    ? { ...(await readTemplate(await presetDirectory(options.preset))), preset: options.preset }
    : options.template
      ? await readTemplate(
          typeof options.template === 'string' ? options.template : options.template.directory,
        )
      : undefined;
  const mismatch = template && templateMismatch(template, { framework, features });
  if (mismatch) throw new Error(`${mismatch} Set --framework and --features to fit it.`);
  return {
    type,
    target,
    name,
    ...(type === 'plugin'
      ? {
          pluginId,
          sort,
          summary: words(options.summary),
          repository: words(options.repository),
          homepage: address(options.homepage, '--homepage'),
        }
      : {}),
    framework,
    features,
    packageManager: type === 'plugin' ? 'npm' : packageManager,
    sample: type === 'app' && !options.starter && !!options.sample,
    template,
    starter: options.starter,
    items,
    install: options.install !== false,
    existing,
  };
}

/** A given text without the space around it; undefined when nothing was given. */
const words = (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** An option that is a web address, as given; anything else is refused before a file is written. */
function address(value, option) {
  const text = words(value);
  if (text === undefined) return undefined;
  let url;
  try {
    url = new URL(text);
  } catch {
    url = undefined;
  }
  if (!url || !['https:', 'http:'].includes(url.protocol))
    throw new Error(`${option} takes a web address such as https://example.com/docs.`);
  return text;
}

/**
 * The plugin ID a package name gives, checked the way `bitakit add plugin` checks a plugin's
 * name: the same name rule, and the same list of paths apps own (a page there is never reached).
 */
function pluginIdOf(name) {
  const id = packagePluginId(name);
  const from = `The plugin ID comes from the package name "${name}"; choose another name.`;
  try {
    validatePluginId(id, 'plugin ID');
  } catch (error) {
    throw new Error(`${error.message} ${from}`);
  }
  if (reservedPluginNames.has(id))
    throw new Error(
      `The plugin ID "${id}" is reserved for app routes (${[...reservedPluginNames].join(', ')}). ${from}`,
    );
  return id;
}

/**
 * What a plugin package ships (`pluginSorts`; a feature unless named). A skill is named like the
 * plugin ID, so that ID must also be a skill name (which is at most 64 characters). It is never
 * one of BitaKit's own skills: those start with "bitakit-", which a plugin ID never does.
 * Without a plugin ID only the sort is checked, as the command line does before it asks anything.
 */
export function pluginSortOf(sort = 'feature', pluginId) {
  if (!pluginSorts.includes(sort))
    throw new Error(
      `--plugin takes ${pluginSorts.join(', ')} or nothing (a feature); "${sort}" is none of them. The directory comes first: create-app <directory> --plugin ${pluginSorts[1]}.`,
    );
  const checked = sort === 'skill' && pluginId !== undefined && skillNameSchema.safeParse(pluginId);
  if (checked && !checked.success)
    throw new Error(
      `Invalid skill name. ${checked.error.issues[0].message} The skill is named like the plugin ID "${pluginId}"; choose a shorter package name.`,
    );
  return sort;
}

/**
 * Creates an app or a standalone plugin package, in a new directory or an existing folder.
 * Resolves to the target and, for an existing folder, the generated paths left out because the
 * user's own version stays (`kept`), and after an install `selection`: what `chooseItems` chose
 * for the replaceable parts the marketplace items (`plan.items`) fill and what it left open,
 * `setup`: what `setUpItems` wrote into the app for their packages, and for an app `skills`: what
 * `writePackageSkills` answered for the agent skills its installed packages ship. An error raised
 * before anything was written to the destination has `targetUnchanged: true`.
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
  let kept = [];
  if (!existing) {
    await mkdir(path.dirname(plan.target), { recursive: true });
    await create({});
  } else {
    kept = await createInExistingFolder(plan.target, (staged) =>
      create({ target: staged, install: false }),
    );
    // Installing runs once the project is in place, so a failed install leaves it there to inspect.
    if (plan.install) await run(plan.packageManager, ['install'], plan.target);
  }
  // What an item needs and offers is read from its installed package, so both follow the install.
  const setup = plan.install
    ? await setUpItems(plan.target, plan.items, {
        // In CI pnpm refuses an install that changes the lockfile the first one wrote.
        install: () =>
          run(
            plan.packageManager,
            ['install', ...(plan.packageManager === 'pnpm' ? ['--no-frozen-lockfile'] : [])],
            plan.target,
          ),
      })
    : undefined;
  const selection = plan.install ? await chooseItems(plan.target, plan.items) : undefined;
  // The agent skills the installed packages ship, beside BitaKit's own; they too are read from
  // the installed packages. `bitakit init` copies them into an app created without an install.
  const skills =
    plan.install && plan.type !== 'plugin' ? await writePackageSkills(plan.target) : undefined;
  return { target: plan.target, kept, selection, setup, skills };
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
  // After the local tarballs: an item's package comes from the registry unless a tarball has it.
  if (plan.items.length) await addItemPackages(plan.target, plan.items);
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
