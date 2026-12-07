import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import {
  describeDefinitions,
  describeModule,
  describePermissions,
  readThemeFiles,
  serverActionsOf,
} from '@bitakit/discovery';
import { itemSortOf, providesSchema } from '@bitakit/marketplace-format';
import { recordKeys } from './inventory.mjs';
import { readSkillDefinition } from './skill-source.mjs';
import { starterKind } from './starter-archive.mjs';

// What a plugin package offers (`dist/plugin.provides.json`, the record
// `@bitakit/marketplace-format` defines): pages, Actions, services, settings, configs, slots,
// events, server operations, themes and agent skills. Read statically from the source with the runtime's naming rules,
// never by running it, so the record exists before the first build and a marketplace can show
// what an item brings without installing it.

const join = (...parts) => parts.filter(Boolean).join('.');

/**
 * The access shapes the record knows (`'public'`, `'user'`, `'organization'`,
 * `{ permission: { … } }`), taken from the record's own schema so the two never differ.
 */
const knownAccess = providesSchema.shape.operations.unwrap().element.shape.access;

/**
 * What one `settings.ts` declares, read from the first
 * `defineSettings({ name: setting({ … }) }, { … })` it holds:
 *
 * - `settings`: each name with its literal `default` (as JSON text), `scope` (`user` when unset)
 *   and `control`; `null` when the record is not written out as a literal;
 * - `path`: the literal `path` of the second argument, the URL segment of the settings page
 *   (Core serves it at `/settings/<path>`, at `/settings/<plugin id>` without one);
 * - `pathUnread`: the second argument may set a `path` this reader cannot give (it is no object
 *   literal, spreads another object, or its `path` is no string literal). The page's address is
 *   then unknown, and nothing is guessed.
 */
async function settingsOf(file) {
  const tree = ts.createSourceFile(
    file,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  let found;
  let section;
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
      section = node.arguments[1];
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
  // The section options: only an object literal whose every member has a plain name can say
  // whether a `path` is set. A spread, a computed name or another expression may carry one.
  let segment;
  let pathUnread = false;
  if (section && !ts.isObjectLiteralExpression(section)) pathUnread = true;
  else
    for (const property of section?.properties ?? []) {
      if (!property.name || ts.isComputedPropertyName(property.name)) pathUnread = true;
      else if (property.name.text === 'path') {
        segment = ts.isPropertyAssignment(property) ? text(property.initializer) : undefined;
        if (!segment) pathUnread = true;
      }
    }
  return { settings: found ?? null, ...(segment ? { path: segment } : {}), pathUnread };
}

/**
 * How a client Action's fields read for the record: `internal` is `true` or `false` for a literal
 * (also through a local `const`; unset is `false`) and `null` when it is not one; `title` is the
 * literal title; `unread` says that a field of an Action the record lists is not a literal. An
 * internal Action is not listed, so its other fields are not asked for.
 */
function actionFacts(fields, { unwrap, literal, ts: syntax }) {
  const flag = fields.has('internal') ? unwrap(fields.get('internal')) : undefined;
  const internal = !fields.has('internal')
    ? false
    : flag?.kind === syntax.SyntaxKind.TrueKeyword
      ? true
      : flag?.kind === syntax.SyntaxKind.FalseKeyword
        ? false
        : null;
  const title = fields.has('title') ? literal(fields.get('title')) : undefined;
  return {
    internal,
    title,
    unread: internal === null || (internal === false && fields.has('title') && title === undefined),
  };
}

/**
 * The record of one plugin module. `module` is `describeModule`'s answer for its source folder,
 * `operations` its server operations as `serverActionsOf` reads them. Files whose content is not
 * written as literals are listed in `unresolved`; the record then lacks what they declare. That
 * covers a slot component whose file name gives no slot (`ui/slots/index.ts` names it in its
 * export), an operation whose `access` is not one of the shapes the record knows (it is listed
 * without access) and a settings page whose `path` cannot be read. Never throws for such a
 * source: a package that builds always has a record.
 *
 * Actions flagged `internal: true` are left out, as in every Action enumeration; an `internal`
 * that is not a literal leaves the Action out too and lists its file as unresolved. Server
 * operations cannot carry the flag (`serverActionsOf` refuses it as a client-only field).
 *
 * Themes (`themes/<id>.json`) are listed with their id and name, agent skills
 * (`skills/<name>/SKILL.md`) with the name and description of their frontmatter. A theme file
 * that is not JSON or lacks either, and a skill whose frontmatter is not the Agent Skills
 * format's (`readSkillDefinition`), are the sources this rejects for, naming the file: an app
 * would refuse them the same way.
 */
export async function describeProvides({ id, module, operations = [] }) {
  const source = (file) => path.relative(module.directory, file).split(path.sep).join('/');
  const unresolved = new Set();
  const definitions = async (entries, helper, properties = [], inspect) => {
    const read = await describeDefinitions(entries, {
      helper,
      moduleId: id,
      properties,
      inspect,
    });
    for (const file of read.unresolved) unresolved.add(source(file));
    return read.definitions;
  };
  const actions = [];
  for (const item of await definitions(module.actions, 'defineAction', [], actionFacts)) {
    if (item.unread) unresolved.add(source(item.file));
    // Only a literal `false` (or no flag) is known to be public; nothing else is listed.
    if (item.internal === true || item.internal === null) continue;
    actions.push({ id: item.id, ...(item.title ? { title: item.title } : {}) });
  }
  const services = await definitions(module.services, 'defineService');
  const slots = await definitions(module.slotDefinitions, 'defineSlot', ['accepts', 'policy']);
  const settings = [];
  let settingsPath;
  for (const entry of module.settings) {
    const read = await settingsOf(entry.file).catch(() => ({ settings: null, pathUnread: false }));
    if (!read.settings || read.pathUnread) unresolved.add(source(entry.file));
    for (const { name, ...rest } of read.settings ?? [])
      settings.push({ key: join(id, name), ...rest });
    settingsPath ??= read.path;
  }
  const events = [];
  for (const entry of module.events) {
    const keys = await recordKeys(entry.file, 'defineEvents').catch(() => null);
    if (!keys) unresolved.add(source(entry.file));
    else for (const key of keys) events.push({ id: join(id, key) });
  }
  // A slot component's slot is its file's name. An index file has none (the runtime takes the
  // slot from its export, which no static reader gives), so that fill is not guessed.
  const fills = [];
  for (const item of module.slots) {
    if (item.path) fills.push({ slot: item.path });
    else unresolved.add(source(item.file));
  }
  const accessOf = (operation) => {
    if (operation.access !== null && knownAccess.safeParse(operation.access).success)
      return { access: operation.access };
    unresolved.add(source(operation.file));
    return {};
  };
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const themes = await readThemeFiles(module.themes ?? [], { shown: source });
  const skills = [];
  for (const file of module.skills ?? [])
    skills.push(await readSkillDefinition(path.dirname(file), { shown: source }));
  return {
    version: 1,
    pluginId: id,
    pages: module.pages
      .map((item) => ({ path: `/${id}${item.path ? `/${item.path.split('.').join('/')}` : ''}` }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    settingsPage: module.settings.length > 0 || Boolean(module.settingsPage),
    ...(settingsPath ? { settingsPath } : {}),
    actions: actions.sort(byId),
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
        ...fills,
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
        ...accessOf(operation),
        exposed: Boolean(operation.exposed),
      }))
      .sort(byId),
    themes: themes.map((theme) => ({ id: theme.id, name: theme.name })).sort(byId),
    skills: skills.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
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
 * Whether a project that is no plugin package is started and checked as a Starter (a complete
 * app): its `marketplace/listing.json` says so (`typed.kind`), or it has an app framework. Any
 * other folder without a `bitakit.plugin` entry is neither a plugin package nor an app; the page
 * commands share this one rule so they never disagree about a folder.
 */
export const isStarterProject = (project, typed = {}) =>
  project.kind !== 'plugin' && (typed?.kind === starterKind || project.framework !== undefined);

/**
 * The item sort of a project for the page standard (`itemSortOf`): an app is handed in as a
 * `starter`; a plugin package's sort follows from what it fills, whether it has pages and
 * whether it ships themes or agent skills.
 */
export async function projectSort(project, provides) {
  if (project.kind !== 'plugin') return 'starter';
  const record = provides ?? (await projectProvides(project));
  return itemSortOf({
    fills: record.slots.fills.map((entry) => entry.slot),
    pages: record.pages.length + (record.settingsPage ? 1 : 0),
    themes: record.themes?.length ?? 0,
    skills: record.skills?.length ?? 0,
  });
}
