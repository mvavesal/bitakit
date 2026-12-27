import ts from 'typescript';

// Edits to the object an app's own file exports: `export default { … }` or
// `export default define…({ … })`, as `bitakit.config.ts` and `roles.ts` write it. An edit changes
// the named entry only; order, comments and everything else stay as the person wrote them.

/** The longest line an edit leaves; a longer one is written with one entry per line. */
const width = 100;

export const parseConfig = (source, fileName = 'bitakit.config.ts') =>
  ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

export const named = (node, name) =>
  ts.isPropertyAssignment(node) &&
  (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
  node.name.text === name;

/** An expression without the parentheses, `as …` and `satisfies …` around it. */
function bare(expression) {
  while (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression)
  )
    expression = expression.expression;
  return expression;
}

/** The object literal of `export default { … }` or `export default defineBitaKit({ … })`. */
export function configObject(file) {
  for (const statement of file.statements) {
    if (!ts.isExportAssignment(statement) || statement.isExportEquals) continue;
    let expression = bare(statement.expression);
    if (ts.isCallExpression(expression) && expression.arguments[0])
      expression = expression.arguments[0];
    if (ts.isObjectLiteralExpression(expression)) return expression;
  }
  return undefined;
}

/** `source` with `text` as the first property of `object`, on its own line when the object spans lines. */
export function withFirstProperty(source, file, object, text) {
  const open = object.getStart(file) + 1;
  const first = object.properties[0];
  if (!first) return `${source.slice(0, open)} ${text} ${source.slice(object.getEnd() - 1)}`;
  const gap = source.slice(open, first.getStart(file));
  const lineBreak = gap.includes('\n');
  const indent = lineBreak ? gap.slice(gap.lastIndexOf('\n') + 1) : '';
  return lineBreak
    ? `${source.slice(0, open)}\n${indent}${text},${source.slice(open)}`
    : `${source.slice(0, open)} ${text},${source.slice(open)}`;
}

/** `source` without `property` of `object`, including the comma that belonged to it. */
export function withoutProperty(source, file, object, property) {
  const index = object.properties.indexOf(property);
  const next = object.properties[index + 1];
  if (next) return source.slice(0, property.getStart(file)) + source.slice(next.getStart(file));
  const previous = object.properties[index - 1];
  const from = previous ? previous.getEnd() : object.getStart(file) + 1;
  // A trailing comma after the last property goes with it.
  const after = source.slice(property.getEnd());
  const comma = /^\s*,/.exec(after)?.[0].length ?? 0;
  const tail = source.slice(property.getEnd() + comma);
  // The only property: the braces close up again.
  return source.slice(0, from) + (previous ? tail : tail.trimStart());
}

/**
 * What stands under `key` in an object literal: the expression, `null` when the object has no such
 * key, or undefined when that cannot be told from the text (a spread may bring the key, or it is
 * written in shorthand).
 */
export function valueOf(object, key) {
  const property = object.properties.find((item) => item.name?.text === key);
  if (property) return named(property, key) ? bare(property.initializer) : undefined;
  return object.properties.some((item) => ts.isSpreadAssignment(item)) ? undefined : null;
}

const entriesOf = (literal) => literal.elements ?? literal.properties;

/** The literal at `keys` below `object`, with the keys the object lacks; undefined when it is no literal. */
function literalAt(object, keys) {
  let literal = object;
  for (const [index, key] of keys.entries()) {
    if (!ts.isObjectLiteralExpression(literal)) return undefined;
    const value = valueOf(literal, key);
    if (value === null) return { literal, missing: keys.slice(index) };
    if (!value || !(ts.isObjectLiteralExpression(value) || ts.isArrayLiteralExpression(value)))
      return undefined;
    literal = value;
  }
  return { literal, missing: [] };
}

/** One step of the file's own indentation; the lines of a block comment do not count. */
const indentStep = (source) => /^([ \t]+)[^\s*]/m.exec(source)?.[1] ?? '  ';
const indentAt = (source, position) =>
  /^[ \t]*/.exec(source.slice(source.lastIndexOf('\n', position - 1) + 1))[0];

/** `source` with `texts` as the last entries of `literal`, on lines of their own when it spans lines. */
function append(source, literal, texts) {
  const close = literal.getEnd() - 1;
  const entries = entriesOf(literal);
  const last = entries.at(-1);
  const after = source.slice(last?.getEnd() ?? literal.getStart() + 1, close);
  if (after.includes('\n')) {
    const indent = last
      ? indentAt(source, last.getStart())
      : indentAt(source, close) + indentStep(source);
    // Before the line of the closing bracket, so a comment beside the last entry stays there.
    const end = close - (after.length - after.lastIndexOf('\n'));
    const comma = last && !entries.hasTrailingComma ? ',' : '';
    const from = last?.getEnd() ?? end;
    return `${source.slice(0, from)}${comma}${source.slice(from, end)}${texts
      .map((text) => `\n${indent}${text},`)
      .join('')}${source.slice(end)}`;
  }
  if (last)
    return `${source.slice(0, last.getEnd())}, ${texts.join(', ')}${source.slice(last.getEnd())}`;
  const space = ts.isObjectLiteralExpression(literal) ? ' ' : '';
  return `${source.slice(0, close)}${space}${texts.join(', ')}${space}${source.slice(close)}`;
}

/** `source` with the literal at `keys` on several lines, one per entry, when its line is too long. */
function opened(source, keys) {
  const literal = literalAt(configObject(parseConfig(source)), keys)?.literal;
  if (!literal) return source;
  const [start, end] = [literal.getStart(), literal.getEnd()];
  const text = source.slice(start, end);
  const lineEnd = source.indexOf('\n', start);
  const line = source.slice(
    source.lastIndexOf('\n', start) + 1,
    lineEnd < 0 ? source.length : lineEnd,
  );
  // A literal on several lines already, or with a comment inside, stays as it is written.
  if (line.length <= width || text.includes('\n') || /\/[/*]/.test(text)) return source;
  const indent = indentAt(source, start);
  const lines = entriesOf(literal).map(
    (entry) => `${indent}${indentStep(source)}${source.slice(entry.getStart(), entry.getEnd())},\n`,
  );
  return `${source.slice(0, start + 1)}\n${lines.join('')}${indent}${source.slice(end - 1)}`;
}

/**
 * `source` with `texts` (entries as code writes them) at the end of the object or the list
 * (`list: true`) at `keys` of the exported object; keys it lacks are added on the way. Undefined
 * when the file exports no object literal or something else than a literal stands on the path:
 * then a person has to write the entry.
 */
export function withEntries(source, keys, texts, { list = false } = {}) {
  const object = configObject(parseConfig(source));
  const found = object && literalAt(object, keys);
  if (!found) return undefined;
  const { literal, missing } = found;
  if (ts.isArrayLiteralExpression(literal) !== (list && !missing.length)) return undefined;
  const added = missing.length
    ? [
        missing.reduceRight(
          (inner, key, index) => (index ? `{ ${key}: ${inner} }` : `${key}: ${inner}`),
          list ? `[${texts.join(', ')}]` : `{ ${texts.join(', ')} }`,
        ),
      ]
    : texts;
  // From the outside in: an outer literal that opens up often makes the inner one fit its line.
  return keys.reduce(
    (text, _key, index) => opened(text, keys.slice(0, index + 1)),
    opened(append(source, literal, added), []),
  );
}
