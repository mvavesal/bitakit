import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

/** The replaceable part that frames every normal page: the app's shell. */
export const framePart = 'layout.app';

/**
 * One replaceable part as `describeSlots` reports it: the candidates an app can pick from, what
 * renders now and what `bitakit.config.ts` chooses. `exists` is false when no installed package or
 * plugin declares the part (an app without a frame).
 */
export function describeShell(slots, part = framePart) {
  const slot = slots.slots.find((entry) => entry.id === part);
  const selection = slot?.selection;
  return {
    part,
    exists: Boolean(slot),
    owner: slot?.owner ?? null,
    candidates: selection?.candidates ?? [],
    renders: selection?.renders ?? null,
    reason: selection?.reason ?? null,
    choice: selection?.choice ?? null,
  };
}

/** The short human listing of one part. */
export function formatShell(shell) {
  if (!shell.exists)
    return [
      `No "${shell.part}" part exists in this app.`,
      shell.part === framePart
        ? 'Install a shell such as @bitakit/shell, or write src/layouts/app.tsx.'
        : 'npx bitakit slots lists the parts this app has.',
    ];
  const fallback = shell.owner ? `the default of "${shell.owner}"` : 'the default';
  return [
    `${shell.part}`,
    `  renders     ${shell.renders ?? fallback}${shell.reason === 'ambiguous' ? ' (several candidates and no choice)' : shell.reason === 'choice-unavailable' ? ' (the choice names no candidate)' : ''}`,
    `  candidates  ${shell.candidates.length ? shell.candidates.join(', ') : 'none besides the default'}`,
    `  chosen      ${shell.choice ?? 'nothing in bitakit.config.ts'}`,
    '',
    `Use another:  npx bitakit shell use <name>${shell.part === framePart ? '' : ` --part ${shell.part}`}`,
    `The default:  npx bitakit shell reset${shell.part === framePart ? '' : ` --part ${shell.part}`}`,
  ];
}

/**
 * The candidate a name means: `plugin:variant` exactly, a plugin with one candidate, a plugin's
 * variant `default` when it offers several, or a variant that only one plugin offers. With
 * `plugin: true` the name is a plugin's ID and never a variant (an installed package's name, which
 * `candidateName` turned into its plugin's ID). Throws with the candidates when the name fits none
 * or several.
 */
export function resolveCandidate(candidates, name, { plugin: only = false } = {}) {
  const matches = candidates.includes(name)
    ? [name]
    : candidates.filter((candidate) => {
        const [plugin, variant] = candidate.split(':');
        return plugin === name || (!only && variant === name);
      });
  if (matches.length === 1) return matches[0];
  // A plugin with several variants: its name alone means the one called `default`, which is what
  // the file `layouts/<family>.tsx` is. Without such a variant the name stays undecided.
  const usual = `${name}:default`;
  if (matches.includes(usual) && matches.every((candidate) => candidate.split(':')[0] === name))
    return usual;
  const list = candidates.length ? candidates.join(', ') : 'none';
  throw new Error(
    matches.length
      ? `"${name}" fits several candidates: ${matches.join(', ')}. Name one exactly.`
      : `No candidate "${name}". Candidates: ${list}.`,
  );
}

/**
 * A name as `resolveCandidate` takes it, with an installed package's name replaced by its plugin's
 * id: `@acme/bitakit-rail` is `rail`, `@acme/bitakit-rail:compact` is `rail:compact`. People copy
 * the package name from a marketplace's Install dialog. Any other name is returned as it is.
 */
export function candidateName(description, name) {
  const at = name.lastIndexOf(':');
  // A scope's "@" never follows a colon, so a colon splits off a variant only after the name.
  const [head, variant] = at > 0 ? [name.slice(0, at), name.slice(at + 1)] : [name, undefined];
  const wanted = head.toLowerCase();
  const found = Object.values(description.packagePlugins ?? {}).find(
    (entry) =>
      entry.selected !== false &&
      entry.pluginId &&
      (entry.name === wanted || entry.dependencyName === wanted),
  );
  if (!found) return name;
  return variant === undefined ? found.pluginId : `${found.pluginId}:${variant}`;
}

/** The other candidates of the plugin that offers `candidate`: its further variants in a part. */
export function otherVariants(candidates, candidate) {
  const plugin = candidate.split(':')[0];
  return candidates.filter((other) => other !== candidate && other.split(':')[0] === plugin);
}

/**
 * What choosing a plugin everywhere means (`shell use <name> --all`): for every replaceable part
 * it has a candidate for, the candidate to choose, or `candidates` when it offers several there
 * and neither the name nor a variant `default` picks one. `name` is a plugin or `plugin:variant`;
 * the variant decides in the parts that have it, `default` in the others. A choice made among
 * several lists the rest as `others`. Empty when the plugin fills no part.
 */
export function plannedParts(slots, name) {
  const [plugin, variant] = name.split(':');
  const parts = [];
  for (const slot of slots.slots) {
    const own = (slot.selection?.candidates ?? []).filter(
      (candidate) => candidate.split(':')[0] === plugin,
    );
    if (!own.length) continue;
    const picked =
      own.length === 1
        ? own[0]
        : ((variant === undefined
            ? undefined
            : own.find((candidate) => candidate === `${plugin}:${variant}`)) ??
          own.find((candidate) => candidate === `${plugin}:default`));
    const others = picked ? own.filter((candidate) => candidate !== picked) : [];
    parts.push(
      picked
        ? { part: slot.id, candidate: picked, ...(others.length ? { others } : {}) }
        : { part: slot.id, candidates: own },
    );
  }
  return parts;
}

const named = (node, name) =>
  ts.isPropertyAssignment(node) &&
  (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
  node.name.text === name;

/** The object literal of `export default { … }` or `export default defineBitaKit({ … })`. */
function configObject(file) {
  for (const statement of file.statements) {
    if (!ts.isExportAssignment(statement) || statement.isExportEquals) continue;
    let expression = statement.expression;
    while (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression)
    )
      expression = expression.expression;
    if (ts.isCallExpression(expression) && expression.arguments[0])
      expression = expression.arguments[0];
    if (ts.isObjectLiteralExpression(expression)) return expression;
  }
  return undefined;
}

/** `source` with `text` as the first property of `object`, on its own line when the object spans lines. */
function withFirstProperty(source, file, object, text) {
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
function withoutProperty(source, file, object, property) {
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
 * The text of a `bitakit.config.ts` with `choose[part]` set to `value`, or without it when `value`
 * is undefined (an emptied `choose` is removed too). Everything else stays as written. Returns
 * undefined when the file has no configuration object to edit, or `choose` is not an object
 * literal: then the line has to be written by hand.
 */
export function withChoice(source, part, value, fileName = 'bitakit.config.ts') {
  const parse = (text) =>
    ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const file = parse(source);
  const object = configObject(file);
  if (!object) return undefined;
  const choose = object.properties.find((property) => named(property, 'choose'));
  const entry = `'${part}': '${value}'`;
  if (!choose)
    return value === undefined
      ? source
      : withFirstProperty(source, file, object, `choose: { ${entry} }`);
  if (!ts.isObjectLiteralExpression(choose.initializer)) return undefined;
  const choices = choose.initializer;
  const current = choices.properties.find((property) => named(property, part));
  if (value !== undefined) {
    if (!current) return withFirstProperty(source, file, choices, entry);
    return (
      source.slice(0, current.initializer.getStart(file)) +
      `'${value}'` +
      source.slice(current.initializer.getEnd())
    );
  }
  if (!current) return source;
  if (choices.properties.length > 1) return withoutProperty(source, file, choices, current);
  return withoutProperty(source, file, object, choose);
}

/**
 * Writes the choice into the app's `bitakit.config.ts` (created when missing). Returns the file and
 * whether it changed; throws with the line to add when the file cannot be edited safely.
 */
export async function chooseCandidate(root, part, value) {
  const file = path.join(root, 'bitakit.config.ts');
  const source = await readFile(file, 'utf8').catch(() => undefined);
  if (source === undefined) {
    if (value === undefined) return { file, changed: false };
    await writeFile(
      file,
      `import { defineBitaKit } from '@bitakit/discovery';\n\nexport default defineBitaKit({ choose: { '${part}': '${value}' } });\n`,
    );
    return { file, changed: true };
  }
  const next = withChoice(source, part, value);
  if (next === undefined)
    throw new Error(
      value === undefined
        ? `bitakit.config.ts could not be edited. Remove '${part}' from its choose entry by hand.`
        : `bitakit.config.ts could not be edited. Add this to its configuration by hand: choose: { '${part}': '${value}' }`,
    );
  if (next !== source) await writeFile(file, next);
  return { file, changed: next !== source };
}
