import { readdir, readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { validatePackageStyles, resolveStylesheet, resolvePluginEntry } from './styles.mjs';
import { staticPluginId } from './package-identity.mjs';
import { packageOrigin } from './plugin-metadata.mjs';
import { readThemeFiles } from './themes.mjs';

/**
 * Reads opt-in metadata (`bitakit` in package.json, `foundation` as the older name) from direct
 * dependencies and, transitively, from the plugin packages they depend on, so a plugin package
 * activates the plugin packages it depends on. Never imports client code in Node.
 */
export async function installedContributions(
  root,
  selection,
  jiti,
  { metadataOnly = false, auditStyles = !metadataOnly } = {},
) {
  if (selection === false)
    return {
      plugins: [],
      kinds: [],
      configurations: {},
      dependencies: {},
      styles: [],
      packages: [],
      slots: [],
    };
  const manifestFile = path.join(root, 'package.json');
  const manifest = await readFile(manifestFile, 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === 'ENOENT') return {};
      throw error;
    });
  const pluginPackages = {};
  const imports = {};
  /** Package plugins' server halves (`bitakit.server`), by plugin entry: `{ specifier, operations }`. */
  const servers = {};
  const plugins = [];
  const kinds = [];
  const configurations = {};
  const dependencies = {};
  const stylesheets = [];
  const packages = [];
  const slots = [];
  const slotDeclarations = [];
  /** Components selected packages put into slots, as their sidecars record them. */
  const slotContributions = [];
  const unresolvedSlots = [];
  /** The theme files of selected plugin packages, by plugin entry (`themes/` beside the entry). */
  const themes = {};
  /** Where each selected plugin package's files lie (the folder of its entry), by plugin entry. */
  const directories = {};
  // What each selected plugin package declares in its permission record: the app's roles may
  // grant it, so it joins the app's permission catalog (`generate.mjs`).
  const permissions = [];
  /** Generation steps of selected packages (`generate` exported by their discovery entry). */
  const generators = [];
  /** The agent skill folders of selected plugin packages (`skills/<name>/` beside the entry). */
  const skills = [];
  const metadataWarnings = [];
  const packageWarnings = [];
  const visited = new Set();
  const selectedNames = new Map();
  const consideredNames = new Set();
  // Finish the legacy breadth-first selection before inspecting inactive dependency trees.
  // An inventory-only edge must never claim a package before an eligible edge reaches it.
  const inventoryQueue = [];
  const queue = Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies })
    .sort()
    .map((name) => ({ name, from: manifestFile }));
  while (queue.length || inventoryQueue.length) {
    const eligible = queue.length > 0;
    const { name, from } = (eligible ? queue : inventoryQueue).shift();
    if (
      Object.entries(selection ?? {}).some(
        ([key, enabled]) => key.toLowerCase() === name.toLowerCase() && enabled === false,
      )
    )
      continue;
    const firstEligible = eligible && !consideredNames.has(name.toLowerCase());
    if (eligible) consideredNames.add(name.toLowerCase());
    let file;
    try {
      file = createRequire(from).resolve(`${name}/package.json`);
    } catch (error) {
      if (error.code === 'MODULE_NOT_FOUND' || error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
        // Inspect only to diagnose an inaccessible opt-in manifest, never to bypass exports.
        for (const directory of createRequire(from).resolve.paths(name) ?? []) {
          const candidateFile = path.join(directory, name, 'package.json');
          const candidate = await readFile(candidateFile, 'utf8')
            .then(JSON.parse)
            .catch((failure) => {
              if (failure.code !== 'ENOENT') throw failure;
            });
          if (candidate?.bitakit || candidate?.foundation) {
            const resolved = await realpath(candidateFile);
            if (visited.has(resolved)) break;
            visited.add(resolved);
            const location = path.relative(root, resolved).split(path.sep).join('/');
            const message = `BitaKit package "${name}" (${location}) cannot expose its discovery metadata. Export "./package.json" from its package.json (${error.code}).`;
            if (firstEligible) throw new Error(message);
            packageWarnings.push(message);
          }
          if (candidate) break;
        }
        continue;
      }
      throw error;
    }
    file = await realpath(file);
    if (visited.has(file)) continue;
    visited.add(file);
    const installed = JSON.parse(await readFile(file, 'utf8'));
    const rootFile = await Promise.resolve()
      .then(() => createRequire(manifestFile).resolve(`${name}/package.json`))
      .then(realpath)
      .catch(() => null);
    const direct = rootFile === file;
    const location = path.relative(root, file).split(path.sep).join('/');
    const metadata = installed.bitakit ?? installed.foundation;
    if (!metadata) continue;
    const canonicalName = (installed.name ?? name).toLowerCase();
    const selected = firstEligible && !selectedNames.has(canonicalName);
    if (selected) {
      selectedNames.set(
        canonicalName,
        `${canonicalName}@${installed.version ?? '?'} (${location})`,
      );
      if (!packages.includes(name)) packages.push(name);
    } else {
      packageWarnings.push(
        `Not selected for activation: ${canonicalName}@${installed.version ?? '?'} (${location}). ${selectedNames.has(canonicalName) ? `Using ${selectedNames.get(canonicalName)}.` : eligible ? `The dependency name "${name}" was already considered earlier in activation traversal.` : 'Only reachable through an unselected package copy.'}`,
      );
    }
    const specifier = (entry) => {
      if (
        typeof entry !== 'string' ||
        !/^\.\/[\w./-]+$/.test(entry) ||
        entry.split('/').includes('..')
      )
        throw new Error(`Invalid BitaKit export in package "${name}".`);
      return `${name}/${entry.slice(2)}`;
    };
    const list = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
    if (metadata.plugin) {
      let publicEntry;
      try {
        publicEntry = specifier(metadata.plugin);
      } catch (error) {
        if (selected) throw error;
        packageWarnings.push(`${location}: ${error.message}`);
      }
      const plugin =
        direct && publicEntry ? publicEntry : `${name}@${installed.version ?? '?'}:${location}`;
      if (selected) plugins.push(plugin);
      pluginPackages[plugin] = {
        name: canonicalName,
        dependencyName: name.toLowerCase(),
        version: installed.version,
        selected,
        origin: packageOrigin('package', installed, metadataWarnings, location),
      };
      // `bitakit build` emits this optional, derived sidecar. Never execute a client entry in Node.
      let entryFile;
      try {
        if (publicEntry) entryFile = resolvePluginEntry(publicEntry, from);
      } catch {}
      imports[plugin] = direct ? publicEntry : entryFile;
      if (selected && !direct && !entryFile)
        throw new Error(`Cannot resolve BitaKit entry "${publicEntry}" from ${location}.`);
      const slotInfo =
        entryFile && /\.[cm]?[jt]sx?$/.test(entryFile)
          ? await readFile(entryFile.replace(/\.[cm]?[jt]sx?$/, '.slots.json'), 'utf8')
              .then(JSON.parse)
              .catch((error) => {
                if (error.code === 'ENOENT') return;
                if (selected) throw error;
                packageWarnings.push(
                  `Cannot read static plugin evidence for ${location}: ${error.message}`,
                );
              })
          : undefined;
      let pluginId = null;
      try {
        pluginId = staticPluginId(
          `${installed.name ?? name}@${installed.version ?? '?'} (${location})`,
          metadata,
          slotInfo,
        );
      } catch (error) {
        if (selected) throw error;
        packageWarnings.push(error.message);
      }
      pluginPackages[plugin].pluginId = pluginId;
      pluginPackages[plugin].origin.pluginId = pluginId;
      if (selected && slotInfo?.version === 1) {
        slotDeclarations.push(
          ...slotInfo.definitions.map((item) => ({ ...item, file: `${name}/${item.file}` })),
        );
        unresolvedSlots.push(...slotInfo.unresolved.map((file) => `${name}/${file}`));
        // Written by newer builds only; a sidecar without the list says nothing about them.
        if (pluginId && Array.isArray(slotInfo.contributions))
          for (const item of slotInfo.contributions)
            if (typeof item?.slot === 'string' && typeof item.file === 'string')
              slotContributions.push({
                slot: item.slot,
                ...(typeof item.key === 'string' ? { key: item.key } : {}),
                plugin: pluginId,
                file: `${name}/${item.file}`,
              });
      }
      if (selected && entryFile) {
        // `bitakit build` (or the package's own build) writes the record beside the entry. A
        // package without one, or one that declares nothing, adds nothing.
        const recordFile = path.join(path.dirname(entryFile), 'plugin.permissions.json');
        const record = await readFile(recordFile, 'utf8')
          .then(JSON.parse)
          .catch((error) => {
            if (error.code === 'ENOENT') return undefined;
            throw new Error(`Cannot read ${location}'s permission record: ${error.message}`);
          });
        const declares = record?.declares;
        if (declares && typeof declares === 'object' && !Array.isArray(declares)) {
          if (Object.keys(declares).length && (pluginId ?? record.pluginId))
            permissions.push({
              owner: pluginId ?? record.pluginId,
              declares,
              source: `${name}/${path.relative(path.dirname(file), recordFile).replaceAll(path.sep, '/')}`,
            });
        } else if (record)
          throw new Error(
            `${location}'s permission record needs "declares" as a record: { "resource": ["operation"] }.`,
          );
      }
      // `bitakit build` copies the package's `src/themes/<id>.json` to `dist/themes/`, beside
      // the entry; a source entry finds them in its own folder the same way.
      if (selected && pluginId && entryFile) {
        directories[plugin] = { id: pluginId, directory: path.dirname(entryFile) };
        const folder = path.join(path.dirname(entryFile), 'themes');
        const names = await readdir(folder).catch((error) => {
          if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
          throw error;
        });
        const found = await readThemeFiles(
          names.map((item) => path.join(folder, item)),
          {
            shown: (item) =>
              `${name}/${path.relative(path.dirname(file), item).split(path.sep).join('/')}`,
          },
        );
        if (found.length) themes[plugin] = found;
        // Agent skills: every folder of `skills/` that holds a SKILL.md. Only listed here; the
        // CLI reads and copies them when asked (`bitakit init --update-agent-files`).
        const skillFolder = path.join(path.dirname(entryFile), 'skills');
        const entries = await readdir(skillFolder, { withFileTypes: true }).catch((error) => {
          if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
          throw error;
        });
        for (const entry of entries
          .filter((item) => item.isDirectory())
          .sort((a, b) => a.name.localeCompare(b.name))) {
          const directory = path.join(skillFolder, entry.name);
          const hasSkill = await readFile(path.join(directory, 'SKILL.md'), 'utf8').then(
            () => true,
            () => false,
          );
          if (hasSkill)
            skills.push({
              name: entry.name,
              directory,
              plugin,
              pluginId,
              package: canonicalName,
              version: installed.version ?? null,
            });
        }
      }
      if (selected && metadata.configuration) configurations[plugin] = metadata.configuration;
      // Plugin IDs the package plugin depends on at runtime; the generator adds them to the plugin.
      const ids = selected ? list(metadata.dependencies) : [];
      for (const id of ids)
        if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(id))
          throw new Error(
            `Invalid plugin dependency in the bitakit manifest of package "${name}".`,
          );
      if (ids.length) dependencies[plugin] = [...new Set(ids)];
      // The server half (2026-11-18): `bitakit build` writes `dist/server.js` and, beside it,
      // `server.json` with the exposed operations, read statically – the server entry never runs here.
      if (selected && direct && metadata.server !== undefined) {
        const serverEntry = specifier(metadata.server);
        let serverFile;
        try {
          serverFile = resolvePluginEntry(serverEntry, from);
        } catch {
          throw new Error(
            `Cannot resolve the BitaKit server entry "${serverEntry}" from ${location}.`,
          );
        }
        const sidecar = await readFile(serverFile.replace(/\.[cm]?[jt]sx?$/, '.json'), 'utf8')
          .then(JSON.parse)
          .catch((error) => {
            if (error.code === 'ENOENT') return { operations: [] };
            throw new Error(`Cannot read ${location}'s server operations: ${error.message}`);
          });
        const operations = Array.isArray(sidecar.operations)
          ? sidecar.operations.filter((item) => typeof item?.id === 'string')
          : [];
        servers[plugin] = {
          specifier: serverEntry,
          operations,
          // The server half's own plugin ID, as `bitakit build` wrote it beside the entry.
          ...(typeof sidecar.pluginId === 'string' ? { pluginId: sidecar.pluginId } : {}),
        };
      }
    }
    if (selected)
      stylesheets.push({
        name,
        manifestFile: file,
        manifest: installed,
        direct,
        dependencies: Object.keys({
          ...installed.dependencies,
          ...installed.peerDependencies,
        }),
        styles: list(metadata.styles).map(specifier),
        theme: list(metadata.theme).map(specifier),
      });
    // Layout packages declare the slots they render, so SlotMap and doctor know them.
    for (const slot of selected ? list(metadata.slots) : []) {
      if (typeof slot !== 'string' || !/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/i.test(slot))
        throw new Error(`Invalid slot name in the bitakit manifest of package "${name}".`);
      if (!slots.includes(slot)) slots.push(slot);
    }
    if (selected && metadata.discovery && !metadataOnly) {
      const entry = await jiti.import(createRequire(from).resolve(specifier(metadata.discovery)));
      // The default export lists the package's contribution kinds. `generate` is a generation
      // step: it runs at the end of generateBitaKit and may write its own `bitakit.gen.*` files.
      const discover = typeof entry === 'function' ? entry : entry?.default;
      if (typeof discover === 'function') kinds.push(...discover());
      else if (typeof entry?.generate !== 'function')
        throw new Error(
          `The discovery entry of package "${name}" exports neither contribution kinds (default) nor a generate step.`,
        );
      if (typeof entry?.generate === 'function')
        generators.push({ package: canonicalName, generate: entry.generate });
    }
    // Plugin packages activate the plugin packages they depend on.
    for (const dependency of Object.keys({
      ...installed.dependencies,
      ...installed.peerDependencies,
    }).sort())
      (selected ? queue : inventoryQueue).push({ name: dependency, from: file });
  }
  const styleSources = auditStyles ? await validatePackageStyles(stylesheets) : [];
  return {
    plugins,
    allPlugins: Object.keys(pluginPackages),
    pluginPackages,
    imports,
    servers,
    kinds,
    configurations,
    dependencies,
    styles: orderStyles(stylesheets),
    styleSources,
    packages,
    slots,
    slotDeclarations,
    slotContributions,
    unresolvedSlots,
    themes,
    directories,
    permissions,
    generators,
    skills,
    warnings: [...metadataWarnings, ...packageWarnings],
    metadataWarnings,
    packageWarnings,
  };
}

/** Package styles after the styles of the packages they depend on; theme files come last. */
function orderStyles(packages) {
  const byName = new Map(packages.map((entry) => [entry.name.toLowerCase(), entry]));
  const ordered = [];
  const visit = (entry, trail = new Set()) => {
    if (ordered.includes(entry) || trail.has(entry)) return;
    trail.add(entry);
    for (const dependency of entry.dependencies) {
      const selected = byName.get(dependency.toLowerCase());
      if (selected) visit(selected, trail);
    }
    ordered.push(entry);
  };
  packages.forEach((entry) => visit(entry));
  const exports = (entry, key) =>
    entry[key].map((value) =>
      entry.direct ? value : resolveStylesheet(value, entry.manifestFile),
    );
  return [
    ...ordered.flatMap((entry) => exports(entry, 'styles')),
    ...ordered.flatMap((entry) => exports(entry, 'theme')),
  ];
}
