import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { describeBitaKit } from '@bitakit/discovery';
import { configObject, parseConfig, valueOf, withEntries } from './config-object.mjs';
import { applyTemplate, readPackageTemplate, templateMismatch } from './template.mjs';

// What installed plugin packages need from the app, written into the app. A package states it by
// what it ships: `bitakit build` records the operations it exposes (`dist/server.json`) and the
// permissions it declares (`dist/plugin.permissions.json`), and its `template/` folder holds the
// files only an app can hold. Keys, plans and texts stay the person's.

const read = (file) =>
  readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
const readJson = async (file) => JSON.parse((await read(file)) ?? 'null');

/**
 * The installed plugin packages with these names, each followed by the plugin packages it brings
 * (its dependencies and peers): installing one activates them all, so they are set up together.
 */
async function installedPackages(app, names) {
  const installed = Object.entries(app.packagePlugins)
    .filter(([entry, item]) => item.selected && !app.catalogPackages.includes(entry))
    .map(([, item]) => item);
  const find = (name) =>
    installed.find((item) => [item.name, item.dependencyName].includes(name.toLowerCase()));
  const found = new Map();
  const add = async (item) => {
    if (found.has(item)) return;
    const folder = path.resolve(app.root, path.dirname(item.origin.metadataLocation));
    const [manifest, server, permissions, template] = await Promise.all([
      readJson(path.join(folder, 'package.json')),
      readJson(path.join(folder, 'dist/server.json')),
      readJson(path.join(folder, 'dist/plugin.permissions.json')),
      readPackageTemplate(folder),
    ]);
    found.set(item, {
      id: item.pluginId,
      name: item.name,
      exposes: (server?.operations ?? []).some((operation) => operation.exposed),
      declares: permissions?.declares ?? {},
      template,
    });
    for (const name of Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })) {
      const next = find(name);
      if (next) await add(next);
    }
  };
  for (const name of names) {
    const item = find(name);
    if (!item)
      throw new Error(
        `"${name}" is no installed plugin package of this app. Installed: ${installed.map((entry) => entry.name).join(', ') || 'none'}.`,
      );
    await add(item);
  }
  return [...found.values()];
}

/**
 * A `bitakit.config.ts` that publishes the operations of these plugins (`server.publish`), so the
 * browser may call them: its `text` and the plugins `added`. A plugin the list names already,
 * whole or by single operations, stays as the app decided. Undefined when the file cannot be
 * edited.
 */
export function withPublished(source, plugins) {
  const object = configObject(parseConfig(source));
  const server = object && valueOf(object, 'server');
  const publish = server && ts.isObjectLiteralExpression(server) && valueOf(server, 'publish');
  const listed =
    publish && ts.isArrayLiteralExpression(publish)
      ? publish.elements.filter((item) => ts.isStringLiteral(item)).map((item) => item.text)
      : [];
  const added = plugins.filter((id) => !listed.some((item) => item.startsWith(`${id}.`)));
  if (!added.length) return { text: source, added };
  const entries = added.map((id) => `'${id}.*'`);
  const text = withEntries(source, ['server', 'publish'], entries, { list: true });
  return text && { text, added };
}

/** What an app's administrators start with: a resource they can read, they need not manage. */
const adminOperations = (operations) =>
  operations.includes('read') && operations.includes('manage') ? ['read'] : operations;

/**
 * A `roles.ts` that grants the permissions packages declare: its `text` and the resources
 * `added`. The role that extends the standard owner gets all of them, the standard admin the same
 * except that a resource with both `read` and `manage` (a paid plan) is only read there. No other
 * role gets anything, and a resource some role holds already stays as the app decided. Undefined
 * when the file cannot be edited or has no such owner.
 */
export function withGrants(source, permissions) {
  const object = configObject(parseConfig(source, 'roles.ts'));
  if (!object) return undefined;
  const held = new Set();
  const standard = {};
  for (const property of object.properties) {
    const id = property.name?.text;
    const role = id === undefined ? undefined : valueOf(object, id);
    if (!role || !ts.isObjectLiteralExpression(role)) return undefined;
    const extended = valueOf(role, 'standard');
    if (extended && ts.isStringLiteral(extended)) standard[extended.text] = id;
    const grants = valueOf(role, 'grants');
    if (grants === null) continue;
    if (!grants || !ts.isObjectLiteralExpression(grants)) return undefined;
    for (const grant of grants.properties) {
      if (grant.name?.text === undefined) return undefined;
      held.add(grant.name.text);
    }
  }
  const missing = Object.entries(permissions).filter(([resource]) => !held.has(resource));
  const added = missing.map(([resource]) => resource);
  if (!added.length) return { text: source, added };
  const grant = (text, role, operationsOf) =>
    withEntries(
      text,
      [role, 'grants'],
      missing.map(
        ([resource, operations]) =>
          `${/^\w+$/.test(resource) ? resource : `'${resource}'`}: [${operationsOf(operations)
            .map((operation) => `'${operation}'`)
            .join(', ')}]`,
      ),
    );
  let text = standard.owner && grant(source, standard.owner, (operations) => operations);
  if (text && standard.admin) text = grant(text, standard.admin, adminOperations);
  return text ? { text, added } : undefined;
}

const words = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/** Who may use what packages declare (`{ resource: operations }`) once `withGrants` wrote it. */
export function describeGrants(permissions) {
  const resources = Object.keys(permissions);
  const read = resources.filter(
    (resource) => adminOperations(permissions[resource]) !== permissions[resource],
  );
  const same = resources.filter((resource) => !read.includes(resource));
  return [
    ...(same.length ? [`owner and admin may use ${words.format(same)}`] : []),
    ...(read.length
      ? [
          `only the owner manages ${words.format(read)}, the admin reads ${read.length === 1 ? 'it' : 'them'}`,
        ]
      : []),
  ].join('; ');
}

/**
 * Sets installed plugin packages up in the app at `root`, each with the plugin packages it brings:
 * publishes the operations they expose (`withPublished`), grants the permissions they declare
 * (`withGrants`) and adds the files of their `template/` folders. It only adds: a file, a grant or
 * a published operation the app has is never changed, so running it again writes nothing.
 *
 * Returns `written` (`{ file, created, note }`, files relative to `root`), `install` (the packages
 * it added to `package.json`, which the app has to install) and `open`: what is left to a person,
 * because a file could not be edited or a package's files are not made for this app.
 */
export async function setUpPackages(root, names) {
  const app = await describeBitaKit(root, { packageMetadataOnly: true });
  const packages = await installedPackages(app, names);
  const written = [];
  const open = [];

  const exposing = packages.filter((item) => item.exposes).map((item) => item.id);
  if (exposing.length) {
    const file = 'bitakit.config.ts';
    const current = await read(path.join(root, file));
    const next = withPublished(
      current ??
        "import { defineBitaKit } from '@bitakit/discovery';\n\nexport default defineBitaKit({});\n",
      exposing,
    );
    if (!next)
      open.push(
        `${file} could not be edited. Let the browser call the operations: server: { publish: [${exposing.map((id) => `'${id}.*'`).join(', ')}] }`,
      );
    else if (next.added.length) {
      await writeFile(path.join(root, file), next.text);
      written.push({
        file,
        created: current === undefined,
        note: `the browser may call the operations of ${words.format(next.added)}`,
      });
    }
  }

  const declares = Object.assign({}, ...packages.map((item) => item.declares));
  if (Object.keys(declares).length) {
    const file = path.posix.join(app.appDirectory, 'roles.ts');
    const current = await read(path.join(root, file));
    const next = current === undefined ? undefined : withGrants(current, declares);
    if (!next)
      open.push(
        `Choose the permissions each role needs in ${file}: ${Object.entries(declares)
          .map(([resource, operations]) => `${resource} (${operations.join(', ')})`)
          .join('; ')}`,
      );
    else if (next.added.length) {
      await writeFile(path.join(root, file), next.text);
      const added = Object.fromEntries(next.added.map((name) => [name, declares[name]]));
      written.push({ file, created: false, note: `${describeGrants(added)}; change it there` });
    }
  }

  const features = Object.values(app.packagePlugins)
    .filter((item) => item.selected)
    .map((item) => item.pluginId);
  const lines = { 'package.json': [], '.env.example': [], '.gitignore': [] };
  for (const { name, template } of packages.filter((item) => item.template)) {
    if (
      app.appDirectory !== 'src' ||
      templateMismatch(template, { framework: app.framework, features })
    ) {
      open.push(
        `${name} has files for another kind of app (${template.files.join(', ')}); its README.md says what this app needs instead`,
      );
      continue;
    }
    const added = await applyTemplate(root, template, { overwrite: false });
    for (const file of added.files) written.push({ file, created: true, note: name });
    lines['package.json'].push(...added.packages);
    lines['.env.example'].push(...added.env.map((line) => line.split('=')[0]));
    lines['.gitignore'].push(...added.ignore);
    open.push(...template.next);
  }
  for (const [file, added] of Object.entries(lines)) {
    // What development needs too is a setup step of the package's listing, not a line here.
    const live = file === '.env.example' ? ', needed by a live server' : '';
    if (added.length) written.push({ file, created: false, note: `${added.join(', ')}${live}` });
  }
  return { written, install: lines['package.json'], open };
}
