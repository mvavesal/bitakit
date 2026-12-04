import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * Reading permissions without running code: a module's `permissions.ts`
 * (`definePermissions({ resource: ['operation'] })`) and an operation's `access`. Only literals
 * count (also through a local `const`, `as const` or `satisfies`); anything else is unresolved, so
 * a tool never presents a guess as the plugin's permissions.
 */

/** Unwraps `as`, `satisfies` and parentheses, and follows identifiers to their local `const`. */
function unwrapper(tree) {
  const variables = new Map();
  for (const statement of tree.statements)
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name))
          variables.set(declaration.name.text, declaration.initializer);
  const unwrap = (node, seen = new Set()) => {
    if (!node) return undefined;
    if (
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isParenthesizedExpression(node)
    )
      return unwrap(node.expression, seen);
    if (!ts.isIdentifier(node)) return node;
    if (seen.has(node.text)) return undefined;
    seen.add(node.text);
    return unwrap(variables.get(node.text), seen);
  };
  return unwrap;
}

const propertyName = (name) =>
  ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? name.text : undefined;

/**
 * `{ resource: ['operation'] }` as plain data, sorted, or null when any part is not a literal.
 * `unwrap` comes from the file the node belongs to.
 */
export function permissionSpec(node, unwrap) {
  const value = unwrap(node);
  if (!value || !ts.isObjectLiteralExpression(value)) return null;
  const spec = {};
  for (const property of value.properties) {
    // `{ notes: [...] }` or `{ notes }` with a local const.
    const shorthand = ts.isShorthandPropertyAssignment(property);
    if (!shorthand && !ts.isPropertyAssignment(property)) return null;
    const resource = propertyName(property.name);
    const list = unwrap(shorthand ? property.name : property.initializer);
    if (resource === undefined || !list || !ts.isArrayLiteralExpression(list)) return null;
    const operations = [];
    for (const element of list.elements) {
      const operation = unwrap(element);
      if (!operation || !ts.isStringLiteralLike(operation)) return null;
      operations.push(operation.text);
    }
    spec[resource] = [...new Set(operations)].sort();
  }
  return Object.fromEntries(Object.entries(spec).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * An operation's `access` node as data: `'public'`, `'user'`, `'organization'`, or
 * `{ permission: { resource: ['operation'] } }`; null when it is not a literal.
 */
export function accessValue(node, unwrap) {
  const value = unwrap(node);
  if (!value) return null;
  if (ts.isStringLiteralLike(value)) return value.text;
  if (!ts.isObjectLiteralExpression(value) || value.properties.length !== 1) return null;
  const [property] = value.properties;
  if (!ts.isPropertyAssignment(property) || propertyName(property.name) !== 'permission')
    return null;
  const permission = permissionSpec(property.initializer, unwrap);
  return permission ? { permission } : null;
}

/**
 * The resources and operations a `permissions.ts` declares, read statically: its default export
 * must be `definePermissions({ ... })` with literal lists. Returns the record, or null when it
 * cannot be read without running the file. Throws when the file has no default export: the name
 * `permissions.ts` is reserved for that declaration, and a module importing it would fail.
 */
export async function describePermissions(file) {
  const tree = ts.createSourceFile(
    file,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const unwrap = unwrapper(tree);
  const helpers = new Set(['definePermissions']);
  let exported;
  let exportsDefault = false;
  for (const statement of tree.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    )
      for (const binding of statement.importClause.namedBindings.elements)
        if ((binding.propertyName ?? binding.name).text === 'definePermissions')
          helpers.add(binding.name.text);
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      exported = statement.expression;
      exportsDefault = true;
    } else if (
      (ts.canHaveModifiers(statement) &&
        ts
          .getModifiers(statement)
          ?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) ||
      (ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some((element) => element.name.text === 'default'))
    )
      exportsDefault = true;
  }
  if (!exportsDefault)
    throw new Error(
      `${file}: permissions.ts has no default export. It is a module's permission declaration (export default definePermissions({ ... })); give other code another file name.`,
    );
  const call = unwrap(exported);
  if (
    !call ||
    !ts.isCallExpression(call) ||
    !ts.isIdentifier(call.expression) ||
    !helpers.has(call.expression.text)
  )
    return null;
  return permissionSpec(call.arguments[0], unwrap);
}
