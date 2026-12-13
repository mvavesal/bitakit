import { resolveName, resolveOverrides } from './name-resolution.mjs';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createJiti } from 'jiti';
import { files, discoverEntries, mergedKindSpecs, serverKindNames } from './entries.mjs';
import { parentDirectory, pluginManifests } from './modules.mjs';
import { installedContributions } from './packages.mjs';
import { detectFramework, loadDiscoveryConfig } from './generate.mjs';
import { componentSlotTarget, describeDefinitions } from './definition-info.mjs';
import { layoutEntries } from './layouts.mjs';
import {
  readPackage,
  readApplicationPackage,
  packageOrigin,
  applicationBundles,
  folderMetadata,
} from './plugin-metadata.mjs';

const builtInKinds = [
  'actions',
  'services',
  'pages',
  'slots',
  'slotDefinitions',
  'providers',
  'configs',
  'interceptors',
  'installers',
];

async function contributionsOf(
  base,
  list,
  relative,
  warnings,
  relativeTo = base,
  { app = false, entries = {}, kinds = [] } = {},
) {
  const result = {};
  for (const kind of builtInKinds) {
    const override = entries[kind];
    if (override === false) {
      result[kind] = [];
      continue;
    }
    let options = {};
    let paths = list;
    if (typeof override === 'string') {
      const target = path.resolve(base, override);
      const local = path.relative(base, target);
      if (local.startsWith('..') || path.isAbsolute(local))
        throw new Error(`Entry "${kind}" points outside the plugin: ${target}`);
      const actual = await realpath(target);
      if (actual !== target) throw new Error(`Symlink entry: ${target}`);
      paths = /\.tsx?$/.test(target) ? [target] : await files(target);
      options = /\.tsx?$/.test(target) ? { explicitFile: target } : { directory: target };
    }
    const found = await discoverEntries(base, paths, kind, {
      ...options,
      relativeTo,
      legacy: !(app && kind === 'providers'),
    });
    warnings.push(...found.warnings);
    result[kind] = found.entries.map((entry) => ({
      path: (kind === 'slots' ? componentSlotTarget(entry) : undefined) ?? entry.path.join('.'),
      file: relative(entry.file),
    }));
  }
  const events = list.find((file) => file === path.join(base, 'events.ts'));
  result.events = events ? [{ path: '', file: relative(events) }] : [];
  const settings = list.find((file) => file === path.join(base, 'settings.ts'));
  result.settings = settings ? [{ path: '', file: relative(settings) }] : [];
  const permissions = list.find((file) => file === path.join(base, 'permissions.ts'));
  result.permissions = permissions ? [{ path: '', file: relative(permissions) }] : [];
  const settingsPage = list.find((file) => file === path.join(base, 'ui', 'settings', 'page.tsx'));
  if (settingsPage) result.settingsPage = relative(settingsPage);
  const layouts = layoutEntries(list, path.join(base, ...(app ? ['layouts'] : ['ui', 'layouts'])));
  if (app || layouts.length)
    result.layouts = layouts.map(({ family, variant, file }) => ({
      family,
      variant,
      file: relative(file),
    }));
  const client = {};
  result.server = await serverOf(base, list, relative, warnings, relativeTo, kinds);
  for (const kind of kinds) {
    const found = await discoverEntries(base, list, kind, { relativeTo });
    warnings.push(...found.warnings);
    if (!found.entries.length) continue;
    const entries = found.entries.map((entry) => ({
      path: entry.path.join('.'),
      file: relative(entry.file),
    }));
    client[kind.name] = entries;
    if (kind.runtime === 'both') result.server.contributions[kind.name] = entries;
  }
  if (Object.keys(client).length) result.contributions = client;
  return result;
}

/**
 * The module's server half: `server/` actions, services and interceptors, and the files of the
 * server-only contribution kinds it knows, by kind name. Other files under `server/` are the
 * module's own code. Placement and field rules are generation errors, not reported here.
 */
async function serverOf(base, list, relative, warnings, relativeTo, kinds) {
  const server = {};
  const describe = async (kind) => {
    const found = await discoverEntries(base, list, kind, { relativeTo, side: 'server' });
    warnings.push(...found.warnings);
    return found.entries.map((entry) => ({
      path: entry.path.join('.'),
      file: relative(entry.file),
    }));
  };
  for (const kind of serverKindNames) server[kind] = await describe(kind);
  server.contributions = {};
  for (const kind of kinds) {
    const entries = await describe(kind);
    if (entries.length) server.contributions[kind.name] = entries;
  }
  return server;
}

/**
 * A read-only summary of what discovery registers: the app module, local plugins with their
 * contribution files, installed plugin packages, package styles and the warnings generation
 * would print. Contribution modules are never executed.
 */
export async function describeBitaKit(
  root,
  { packageMetadataOnly = false, auditPackageStyles = !packageMetadataOnly } = {},
) {
  root = await realpath(root);
  const jiti = createJiti(import.meta.url, { moduleCache: false, fsCache: false });
  const relative = (file) => path.relative(root, file).split(path.sep).join('/');
  const warnings = [];
  const metadataWarnings = [];
  const { config } = await loadDiscoveryConfig(root, jiti);
  const installed = await installedContributions(root, config.packages, jiti, {
    metadataOnly: packageMetadataOnly,
    auditStyles: auditPackageStyles,
  });
  // Package kinds are known only when their discovery hooks run (not with packageMetadataOnly).
  const kinds = mergedKindSpecs(installed.kinds, config.kinds);
  const directory = path.resolve(root, config.plugins?.directory ?? './src/plugins');
  const appRoot = path.resolve(root, config.directory ?? './src');
  const included = Object.entries(config.plugins?.include ?? {}).map(([id, folder]) => ({
    manifestFile: path.join(path.resolve(root, folder), 'plugin.config.ts'),
    id,
  }));
  const manifests = [
    ...pluginManifests(directory, await files(directory)).map((manifestFile) => ({ manifestFile })),
    ...included,
  ];
  const moduleRoots = new Set(manifests.map(({ manifestFile }) => path.dirname(manifestFile)));
  const load = (file) =>
    readFile(file, 'utf8')
      .then(() => jiti.import(file, { default: true }))
      .catch((error) => {
        if (error.code === 'ENOENT' && error.path === file) return {};
        throw error;
      });
  const appManifest = await load(path.join(appRoot, 'plugin.config.ts'));
  const { manifest: appPackage, file: appPackageFile } = await readApplicationPackage(
    appRoot,
    root,
  );
  const bundleContext = applicationBundles(appPackage, config.bundles, metadataWarnings);
  const appFiles = (await files(appRoot, moduleRoots)).filter(
    (file) => !/[\\/]bitakit\.gen\./.test(file),
  );
  const app = {
    id: appManifest.id ?? 'app',
    directory: relative(appRoot),
    origin: packageOrigin('local', appPackage, metadataWarnings, relative(appPackageFile)),
    metadata: folderMetadata(
      'local',
      appPackage,
      appManifest.metadata,
      metadataWarnings,
      relative(path.join(appRoot, 'plugin.config.ts')),
      relative(appPackageFile),
      { application: true },
    ),
    ...(await contributionsOf(appRoot, appFiles, relative, warnings, root, { app: true, kinds })),
  };
  const plugins = [];
  const manifestOf = async ({ manifestFile, id }) => ({
    id: path.basename(path.dirname(manifestFile)),
    ...(await load(manifestFile)),
    ...(id ? { id } : {}),
  });
  // Every plugin's ID first, so a nested child can name the plugin folder around it.
  const idByDirectory = new Map();
  for (const entry of manifests)
    idByDirectory.set(path.dirname(entry.manifestFile), (await manifestOf(entry)).id);
  const pluginNames = [...idByDirectory.values()];
  const pluginOverrides = resolveOverrides(config.plugins?.overrides, pluginNames);
  for (const entry of manifests) {
    const base = path.dirname(entry.manifestFile);
    const manifest = await manifestOf(entry);
    const own = await files(base, new Set([...moduleRoots].filter((item) => item !== base)));
    const declaredParent = manifest.parent ?? idByDirectory.get(parentDirectory(base, moduleRoots));
    const parent = declaredParent ? resolveName(declaredParent, pluginNames) : undefined;
    const { manifest: packageInfo, file: packageFile } = (await readPackage(base)) ??
      (entry.id ? await readPackage(path.dirname(base)) : undefined) ?? {
        manifest: {},
        file: path.join(base, 'package.json'),
      };
    const origin = packageOrigin(
      entry.id ? 'included' : 'local',
      packageInfo,
      metadataWarnings,
      relative(packageFile),
    );
    if (!entry.id && (manifest.memberOf !== undefined || manifest.metadata?.memberOf !== undefined))
      metadataWarnings.push(
        `Membership in local plugin "${manifest.id}" is derived from the application; ignoring its memberOf declaration.`,
      );
    plugins.push({
      id: manifest.id,
      directory: relative(base),
      origin,
      metadata: folderMetadata(
        origin.kind,
        packageInfo,
        manifest.metadata,
        metadataWarnings,
        `${relative(base)}/plugin.config.ts`,
        relative(packageFile),
      ),
      ...(parent ? { parent } : {}),
      // The parent is a lifecycle dependency, as at runtime.
      dependencies: [
        ...new Set([
          ...(manifest.dependencies ?? []).map((id) => resolveName(id, pluginNames)),
          ...(parent ? [parent] : []),
        ]),
      ],
      enabled: pluginOverrides[manifest.id]?.enabled ?? config.plugins?.autoEnable ?? true,
      ...(await contributionsOf(base, own, relative, warnings, root, {
        entries: manifest.entries,
        kinds,
      })),
      // `pages: false` in its override: on, but its page files are left out, as in the generated app.
      ...(pluginOverrides[manifest.id]?.pages === false ? { pages: [] } : {}),
    });
  }
  metadataWarnings.push(...(installed.metadataWarnings ?? []));
  const packageWarnings = installed.packageWarnings ?? [];
  warnings.push(...metadataWarnings, ...packageWarnings);
  const rootManifest = await readFile(path.join(root, 'package.json'), 'utf8').then(
    JSON.parse,
    () => ({}),
  );
  const slotDeclarations = [...(installed.slotDeclarations ?? [])];
  const unresolvedSlots = [...(installed.unresolvedSlots ?? [])];
  for (const module of [app, ...plugins.filter((plugin) => plugin.enabled)]) {
    const result = await describeDefinitions(
      module.slotDefinitions.map((entry) => ({ ...entry, file: path.join(root, entry.file) })),
      {
        helper: 'defineSlot',
        moduleId: module === app ? '' : module.id,
        properties: ['accepts', 'policy'],
      },
    );
    slotDeclarations.push(
      ...result.definitions.map((item) => ({
        ...item,
        file: relative(item.file),
        plugin: module.id,
        policy: item.policy ?? 'list',
      })),
    );
    unresolvedSlots.push(...result.unresolved.map(relative));
  }
  return {
    root,
    ...bundleContext,
    kinds,
    packagePlugins: installed.pluginPackages ?? {},
    framework: config.framework ?? detectFramework(rootManifest),
    pluginsDirectory: relative(directory),
    appDirectory: relative(appRoot),
    app,
    plugins,
    packages: installed.allPlugins ?? installed.plugins,
    catalogPackages: installed.plugins.filter((entry) =>
      (config.catalog ?? []).some((name) =>
        [
          installed.pluginPackages?.[entry]?.name,
          installed.pluginPackages?.[entry]?.dependencyName,
        ].includes(name.toLowerCase()),
      ),
    ),
    installedPackages: installed.packages,
    /** Package plugins whose server half (`bitakit.server`) the generated server file loads. */
    packageServers: installed.plugins.filter(
      (entry) =>
        installed.servers?.[entry] &&
        !(config.catalog ?? []).some((name) =>
          [
            installed.pluginPackages?.[entry]?.name,
            installed.pluginPackages?.[entry]?.dependencyName,
          ].includes(name.toLowerCase()),
        ),
    ),
    styles: (installed.styles ?? []).map((value) =>
      path.isAbsolute(value) ? relative(value) : value,
    ),
    slotDeclarations,
    /**
     * Components installed packages put into slots, read from their build sidecars (`slot`, the
     * candidate `key` of a layout variant, the runtime `plugin` ID and the source `file`).
     * Packages built before the sidecar listed them are missing here and attach at runtime only.
     */
    slotContributions: installed.slotContributions ?? [],
    /**
     * The agent skills selected packages ship (`skills/<name>/SKILL.md` beside their entry, which
     * `bitakit build` copies from the package's `src/skills/`): `name` is the folder name and
     * `directory` the absolute folder. Nothing reads or runs them here; `bitakit init
     * --update-agent-files` copies them into the app's agent folders.
     */
    packageSkills: installed.skills ?? [],
    unresolvedSlots,
    /** Slot names layouts render: `@bitakit/ui`'s app bar, package manifests and `bitakit.config.ts`. */
    slots: [
      ...new Set([
        ...(installed.packages.includes('@bitakit/ui') ? ['app-bar.end'] : []),
        ...(installed.slots ?? []),
        ...(config.slots ?? []),
      ]),
    ],
    /** `choose` of bitakit.config.ts: the occupant the app picks for each `single` slot. */
    choose: config.choose ?? {},
    warnings,
    metadataWarnings,
    packageWarnings,
  };
}

/**
 * The contribution files of one module folder, such as a plugin package's `src`, using app
 * conventions. Integration files are grouped by kind on each side, matching generation.
 */
export async function describeModule(directory, { kinds = [] } = {}) {
  const base = await realpath(directory);
  const list = await files(base);
  const warnings = [];
  const specs = mergedKindSpecs([], kinds);
  const entries = await contributionsOf(base, list, (file) => file, warnings, base, {
    kinds: specs,
  });
  const setup = list.find((file) => file === path.join(base, 'setup.ts'));
  const jsonIn = (folder) =>
    list.filter((file) => path.dirname(file) === path.join(base, folder) && file.endsWith('.json'));
  // `locales/<lang>.json` and `themes/<id>.json`: data a plugin package ships beside its code;
  // `skills/<name>/SKILL.md`: the agent skills it ships for coding agents (with their files);
  // `server/models/<name>.zmodel`: its data models.
  return {
    directory: base,
    kinds: specs,
    ...entries,
    setup,
    locales: jsonIn('locales'),
    themes: jsonIn('themes'),
    skills: list.filter(
      (file) =>
        path.basename(file) === 'SKILL.md' &&
        path.dirname(path.dirname(file)) === path.join(base, 'skills'),
    ),
    // `server/models/<name>.zmodel`: the tables the module brings (read by @bitakit/data).
    models: list.filter(
      (file) =>
        file.endsWith('.zmodel') && file.startsWith(path.join(base, 'server', 'models') + path.sep),
    ),
    warnings,
  };
}
