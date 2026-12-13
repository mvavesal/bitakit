import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyEdits, modify } from 'jsonc-parser';
import { describeBitaKit, describeModule } from '@bitakit/discovery';
import { packageProvides } from '@bitakit/marketplace-format';
import { packageKinds } from './build.mjs';
import { contributionKinds, writeNewFiles } from './add.mjs';
import { appPluginAgentRules, claudeFileFor } from './agent-rules.mjs';
import { exists, findProject } from './project.mjs';
import { namePattern, titleOf, validateName } from './templates.mjs';

const directory = (kind) =>
  (kind.runtime === 'server' ? 'server/' : '') + 'contributions/' + kind.directory;
const suffix = (kind) => (kind.scaffold.extension === 'tsx' ? '.tsx' : '.ts');

/** Only the trusted project's discovery hooks supply templates. A marketplace response never does. */
async function inspect(cwd) {
  const project = await findProject(cwd);
  if (project.configError) throw project.configError;
  if (project.kind === 'plugin') {
    const kinds = await packageKinds(project.root, project.manifest);
    const module = await describeModule(project.moduleRoot, { kinds });
    if (!module.kinds)
      throw new Error('Update @bitakit/discovery to 0.3.12 or later for extension templates.');
    return {
      project,
      kinds: module.kinds,
      modules: [{ ...module, id: project.pluginId }],
      installed: [],
    };
  }
  const app = await describeBitaKit(project.root, { auditPackageStyles: false });
  if (!app.kinds)
    throw new Error('Update @bitakit/discovery to 0.3.12 or later for extension templates.');
  const installed = [];
  for (const [entry, record] of Object.entries(app.packagePlugins ?? {})) {
    const location = record.origin?.metadataLocation;
    if (!location || !record.selected || app.catalogPackages.includes(entry)) continue;
    const file = path.resolve(app.root, path.dirname(location), 'dist/plugin.provides.json');
    const { provides } = await readFile(file, 'utf8')
      .then(JSON.parse)
      .then(packageProvides)
      .catch(() => ({}));
    if (provides?.pluginId === record.pluginId && provides.extensions?.length)
      installed.push({
        plugin: record.pluginId,
        package: record.name,
        extensions: provides.extensions,
      });
  }
  return {
    project,
    kinds: app.kinds,
    modules: [app.app, ...app.plugins.filter((p) => p.enabled)],
    installed,
  };
}

function choices(kinds, command) {
  return kinds.filter(
    (kind) => kind.scaffold?.command === command && typeof kind.scaffold.source === 'function',
  );
}
function recipe(kinds, kind) {
  return [
    kind,
    ...(kind.scaffold.companions ?? []).map((name) => {
      const companion = kinds.find((item) => item.name === name);
      if (!companion?.scaffold?.source)
        throw new Error('Missing companion kind ' + name + ' for ' + kind.name);
      return companion;
    }),
  ];
}

/** Safe to serialize. Include file evidence even for kinds that have no generator. */
export async function listExtensions(cwd) {
  const { project, kinds, modules, installed } = await inspect(cwd);
  const builtins = ['plugin', ...contributionKinds].filter(
    (name) => project.kind === 'app' || !['plugin', 'test'].includes(name),
  );
  const extensions = kinds.map((kind) => {
    const { name, from, runtime, scaffold } = kind;
    const command = scaffold?.command;
    const files = modules.flatMap((mod) => {
      const records = [
        ...(mod.contributions?.[name] ?? []),
        ...(mod.server?.contributions?.[name] ?? []),
      ];
      return [...new Set(records.map((e) => e.file))].map((file) => ({
        plugin: mod.id,
        file: path.isAbsolute(file) ? path.relative(project.root, file) : file,
      }));
    });
    const data = { kind: name, provider: from, runtime, directory: directory(kind), files };
    if (!command || !namePattern.test(command) || !scaffold.source) return data;
    const ambiguous = builtins.includes(command) || choices(kinds, command).length > 1;
    const target = project.kind === 'app' ? '<plugin>/<name>' : '<name>';
    return {
      ...data,
      command,
      description: scaffold.description,
      companions: scaffold.companions ?? [],
      example: 'npx bitakit add ' + (ambiguous ? 'extension ' + name : command) + ' ' + target,
    };
  });
  return { version: 1, project: project.kind, builtins, extensions, installed };
}

export function formatExtensions(report) {
  return [
    'Built in: ' + report.builtins.join(', '),
    ...report.extensions.map(
      (item) =>
        (item.example ?? item.directory) +
        '  ' +
        item.provider +
        ' (' +
        item.runtime +
        ')' +
        (item.description ? '  ' + item.description : '') +
        (item.files.length ? '  ' + item.files.length + ' files' : ''),
    ),
    ...report.installed.flatMap((p) =>
      p.extensions
        .filter((e) => e.files)
        .map((e) => p.package + '  ' + e.kind + ' (' + e.files + ' files)'),
    ),
  ];
}

/** Preserve a package's exports and link the standard server half when a recipe first uses it. */
async function wiring(project, parts) {
  if (project.kind !== 'plugin') return;
  const { root, manifest, metadata } = project;
  const file = path.join(root, 'package.json');
  const before = await readFile(file, 'utf8');
  let after = before;
  const put = (keys, value) => {
    after = applyEdits(
      after,
      modify(after, keys, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }),
    );
  };
  const key = manifest.bitakit ? 'bitakit' : 'foundation';
  const dependencies = new Set(metadata.dependencies ?? []);
  for (const part of parts) {
    const id = part.scaffold.plugin;
    if (id && id !== project.pluginId) dependencies.add(id);
  }
  if (dependencies.size !== (metadata.dependencies ?? []).length)
    put([key, 'dependencies'], [...dependencies]);
  if (parts.some((part) => part.runtime !== 'client') && !metadata.server) {
    if (!manifest.exports?.['./plugin'] || manifest.exports['./server'])
      throw new Error('Configure bitakit.server and its package export first. No files written.');
    put(['exports', './server'], { types: './dist/server.d.ts', default: './dist/server.js' });
    put([key, 'server'], './server');
  }
  if (after !== before) return { file, after };
}

/** The owner supplies source, never a destination. Preview and write use the same plan. */
export async function addExtension(command, target, { cwd, exact = false, dryRun = false } = {}) {
  const { project, kinds } = await inspect(cwd);
  const matches = exact
    ? kinds.filter((k) => k.name === command && k.scaffold?.command)
    : choices(kinds, command);
  if (!matches.length)
    throw new Error(
      'No installed generator for "' + command + '". Run npx bitakit add --list in this project.',
    );
  if (matches.length > 1)
    throw new Error(
      'Choose a generator with npx bitakit add extension <kind> <target>: ' +
        matches.map((k) => k.name).join(', '),
    );
  const parts = recipe(kinds, matches[0]);
  const app = project.kind === 'app';
  const segments = target.split('/');
  if (segments.length !== (app ? 2 : 1))
    throw new Error('Use ' + (app ? '<plugin>/<name>' : '<name>') + ' as the target.');
  const plugin = validateName(app ? segments[0] : project.pluginId, 'plugin name');
  const name = validateName(segments.at(-1));
  const root = app ? path.join(project.pluginsDirectory, plugin) : project.moduleRoot;
  const files = {};
  for (const part of parts) {
    const file = directory(part) + '/' + name + suffix(part);
    files[file] = part.scaffold.source({ plugin, name, title: titleOf(name) });
    if (typeof files[file] !== 'string') throw new Error('No source for ' + part.name);
  }
  if (app && !(await exists(root))) {
    files['AGENTS.md'] = appPluginAgentRules(plugin, files);
    files['CLAUDE.md'] = claudeFileFor();
  }
  const manifest = await wiring(project, parts);
  const planned = Object.keys(files).map((file) => path.join(root, file));
  for (const file of planned)
    if (await exists(file)) throw new Error(file + ' already exists. Nothing was changed.');
  if (!dryRun) {
    await writeNewFiles(root, files);
    if (manifest) await writeFile(manifest.file, manifest.after);
  }
  return {
    version: 1,
    dryRun,
    plugin,
    kind: matches[0].name,
    provider: matches[0].from,
    files: [...planned, ...(manifest ? [manifest.file] : [])].map((file) =>
      path.relative(project.root, file),
    ),
    next: app ? 'npm run typecheck' : 'npx bitakit test',
  };
}
