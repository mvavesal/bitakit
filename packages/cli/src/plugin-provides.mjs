import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import {
  describeDefinitions,
  describeModule,
  describePermissions,
  serverActionsOf,
} from '@bitakit/discovery';
import { itemSortOf } from '@bitakit/marketplace-format';
import { recordKeys } from './inventory.mjs';

// What a plugin package offers (`dist/plugin.provides.json`, the record
// `@bitakit/marketplace-format` defines): pages, Actions, services, settings, configs, slots,
// events and server operations. Read statically from the source with the runtime's naming rules,
// never by running it, so the record exists before the first build and a marketplace can show
// what an item brings without installing it.

const join = (...parts) => parts.filter(Boolean).join('.');

/**
 * The settings one `settings.ts` declares: each name of `defineSettings({ name: setting({ … }) })`
 * with its literal `default` (as JSON text), `scope` (`user` when unset) and `control`. `null`
 * when the record is not written out as a literal.
 */
async function settingsOf(file) {
  const tree = ts.createSourceFile(
    file,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  let found;
  const literal = (node) => {
    if (!node) return undefined;
    if (ts.isStringLiteralLike(node)) return JSON.stringify(node.text);
    if (ts.isNumericLiteral(node)) return node.text;
    if (node.kind === ts.SyntaxKind.TrueKeyword) return 'true';
    if (node.kind === ts.SyntaxKind.FalseKeyword) return 'false';
    if (node.kind === ts.SyntaxKind.NullKeyword) return 'null';
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(node.operand)
    )
      return `-${node.operand.text}`;
    if (ts.isArrayLiteralExpression(node)) {
      const items = node.elements.map(literal);
      return items.includes(undefined) ? undefined : `[${items.join(', ')}]`;
    }
    return undefined;
  };
  const text = (node) => (node && ts.isStringLiteralLike(node) ? node.text : undefined);
  const visit = (node) => {
    if (found !== undefined) return;
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'defineSettings' &&
      node.arguments[0] &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      found = [];
      for (const property of node.arguments[0].properties) {
        if (
          !ts.isPropertyAssignment(property) ||
          !property.name ||
          ts.isComputedPropertyName(property.name)
        ) {
          found = null;
          return;
        }
        const spec =
          ts.isCallExpression(property.initializer) &&
          property.initializer.arguments[0] &&
          ts.isObjectLiteralExpression(property.initializer.arguments[0])
            ? property.initializer.arguments[0]
            : undefined;
        const field = (name) =>
          spec?.properties.find(
            (item) =>
              ts.isPropertyAssignment(item) &&
              item.name &&
              !ts.isComputedPropertyName(item.name) &&
              item.name.text === name,
          )?.initializer;
        const value = literal(field('default'));
        const control = text(field('control'));
        found.push({
          name: property.name.text,
          ...(value === undefined ? {} : { default: value }),
          scope: text(field('scope')) ?? 'user',
          ...(control ? { control } : {}),
        });
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found ?? null;
}

/**
 * The record of one plugin module. `module` is `describeModule`'s answer for its source folder,
 * `operations` its server operations as `serverActionsOf` reads them. Files whose content is not
 * written as literals are listed in `unresolved`; the record then lacks what they declare.
 */
export async function describeProvides({ id, module, operations = [] }) {
  const source = (file) => path.relative(module.directory, file).split(path.sep).join('/');
  const unresolved = new Set();
  const definitions = async (entries, helper, properties = []) => {
    const read = await describeDefinitions(entries, { helper, moduleId: id, properties });
    for (const file of read.unresolved) unresolved.add(source(file));
    return read.definitions;
  };
  const actions = await definitions(module.actions, 'defineAction', ['title']);
  const services = await definitions(module.services, 'defineService');
  const slots = await definitions(module.slotDefinitions, 'defineSlot', ['accepts', 'policy']);
  const settings = [];
  for (const entry of module.settings) {
    const read = await settingsOf(entry.file).catch(() => null);
    if (!read) unresolved.add(source(entry.file));
    else for (const { name, ...rest } of read) settings.push({ key: join(id, name), ...rest });
  }
  const events = [];
  for (const entry of module.events) {
    const keys = await recordKeys(entry.file, 'defineEvents').catch(() => null);
    if (!keys) unresolved.add(source(entry.file));
    else for (const key of keys) events.push({ id: join(id, key) });
  }
  for (const operation of operations)
    if (operation.access === null) unresolved.add(source(operation.file));
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    version: 1,
    pluginId: id,
    pages: module.pages
      .map((item) => ({ path: `/${id}${item.path ? `/${item.path.split('.').join('/')}` : ''}` }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    settingsPage: module.settings.length > 0 || Boolean(module.settingsPage),
    actions: actions
      .map((item) => ({ id: item.id, ...(item.title ? { title: item.title } : {}) }))
      .sort(byId),
    services: services.map((item) => ({ id: item.id })).sort(byId),
    settings,
    configs: module.configs.map((entry) => ({ id: join(id, entry.path) })).sort(byId),
    slots: {
      defines: slots
        .map((item) => ({
          id: item.id,
          ...(item.accepts ? { accepts: item.accepts } : {}),
          policy: item.policy ?? 'list',
        }))
        .sort(byId),
      fills: [
        ...module.slots.map((item) => ({ slot: item.path })),
        ...(module.layouts ?? []).map((item) => ({
          slot: `layout.${item.family}`,
          key: item.variant,
        })),
      ],
    },
    events: events.sort(byId),
    operations: operations
      .map((operation) => ({
        id: operation.id,
        ...(operation.access === null ? {} : { access: operation.access }),
        exposed: Boolean(operation.exposed),
      }))
      .sort(byId),
    unresolved: [...unresolved].sort(),
  };
}

/**
 * What a plugin declares and checks about permissions, read statically for tools such as a
 * marketplace (`dist/plugin.permissions.json`, version 1): `declares`, its `permissions.ts`;
 * `operations`, each server operation's `access`; `unresolved`, the source files whose
 * permissions or access is not a literal (then the record is incomplete, and tools must not
 * present it as the whole). Rejects for a `permissions.ts` without a default export.
 */
export async function describePermissionRecord({ id, module, operations }) {
  const source = (file) => path.relative(module.directory, file).split(path.sep).join('/');
  const unresolved = [];
  const [file] = module.permissions ?? [];
  let declares = {};
  if (file) {
    const read = await describePermissions(file.file);
    if (read) declares = read;
    else unresolved.push(source(file.file));
  }
  for (const operation of operations)
    if (operation.access === null && !unresolved.includes(source(operation.file)))
      unresolved.push(source(operation.file));
  return {
    version: 1,
    pluginId: id,
    declares,
    operations: operations
      .filter((operation) => operation.access !== null)
      .map((operation) => ({ id: operation.id, access: operation.access })),
    unresolved,
  };
}

/** A plugin project's module and server operations, read once for both records. */
async function projectSource(project) {
  const module = await describeModule(project.moduleRoot);
  const operations = await serverActionsOf(module.server?.actions ?? [], {
    moduleId: project.pluginId,
    relativeTo: module.directory,
  });
  return { id: project.pluginId, module, operations };
}

/**
 * The record of a plugin package project (`findProject` with kind `plugin`), read from its
 * source folder. Needs no build.
 */
export async function projectProvides(project) {
  return describeProvides(await projectSource(project));
}

/**
 * Both static records of a plugin project from one reading of its source: `provides` (what
 * `dist/plugin.provides.json` holds) and `permissions` (what `dist/plugin.permissions.json`
 * holds). No build is needed.
 */
export async function projectRecords(project) {
  const source = await projectSource(project);
  return {
    provides: await describeProvides(source),
    permissions: await describePermissionRecord(source),
  };
}

/**
 * The item sort of a project for the page standard (`itemSortOf`): an app is handed in as a
 * `starter`; a plugin package's sort follows from what it fills and whether it has pages.
 */
export async function projectSort(project, provides) {
  if (project.kind !== 'plugin') return 'starter';
  const record = provides ?? (await projectProvides(project));
  return itemSortOf({
    fills: record.slots.fills.map((entry) => entry.slot),
    pages: record.pages.length + (record.settingsPage ? 1 : 0),
  });
}
