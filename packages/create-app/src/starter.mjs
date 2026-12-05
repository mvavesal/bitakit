import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  agentRulesBegin,
  claudeFileFor,
  createCatalogReader,
  projectAgentRules,
  readStarter,
  refreshAgentRules,
  setupFile,
  starterFormat,
  starterText,
  unpackStarter,
  writeAppDevelopmentSkills,
} from '@bitakit/cli';

// A starter is a complete app from a BitaKit marketplace (`--starter <publisher>/<slug>`): one
// archive that becomes the new project as it is. Nothing here scaffolds or composes; the
// generator's own app (`createApp`) and a local `--template` are other ways to start.

const itemId = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

/** `acme/storefront` or `acme/storefront@1.2.0` as `{ id, version }`. */
export function parseStarter(spec) {
  const at = spec.lastIndexOf('@');
  const [id, version] = at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, undefined];
  if (!itemId.test(id) || version === '')
    throw new Error(
      `"${spec}" is not a starter. Use its item id from the marketplace, such as acme/storefront, or acme/storefront@1.2.0 for one version.`,
    );
  return { id, version };
}

/**
 * Reads a starter from a marketplace's public API: what a person should see before anything is
 * created (title, version, publisher and its trust, what it works with, its setup steps) and
 * where its archive is. Nothing is downloaded yet. Throws when the item is unknown or is not a
 * starter. `marketplace` is another marketplace's address; `BITAKIT_MARKETPLACE_URL` otherwise.
 */
export async function readStarterItem(spec, { marketplace, env = process.env, fetch } = {}) {
  const { id, version } = parseStarter(spec);
  const reader = createCatalogReader({ url: marketplace, env, fetch });
  const item = await reader.item(id, version);
  const artifact = item.artifact;
  if (
    item.kind?.installWay !== 'create' ||
    artifact?.type !== 'file' ||
    artifact.format !== starterFormat
  )
    throw new Error(
      `${id} is a ${item.kind?.label ?? 'different kind of item'}, not a starter. Its page says how to install it: ${reader.site}/${id}`,
    );
  if (typeof artifact.path !== 'string' || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? ''))
    throw new Error(`${reader.site} sent an unexpected answer about ${id}.`);
  const text = (value, fallback) => (typeof value === 'string' && value ? value : fallback);
  return {
    marketplace: reader.site,
    id,
    version: text(item.version, version),
    title: text(item.title, id),
    publisher: text(item.publisher, id.split('/')[0]),
    official: item.trust === 'official',
    // What the app connects to; an app of its own has no product.
    product:
      item.product?.id && item.product.id !== '*'
        ? { name: text(item.product.name, item.product.id), range: text(item.product.range, '*') }
        : undefined,
    setup: Array.isArray(item.needs?.setup)
      ? item.needs.setup.filter((step) => typeof step === 'string' && step)
      : [],
    page: `${reader.site}/${id}`,
    artifact: { path: artifact.path, sha256: artifact.sha256 },
  };
}

/**
 * Downloads a starter's archive into a temporary folder and checks it: its bytes against the
 * listing's SHA-256, then its entries against what a starter may hold (`readStarter`). Answers
 * the archive's path, its files, the questions of its `.env.example` and `remove`, which deletes
 * the download again. Nothing reaches the project folder here.
 */
export async function downloadStarter(starter, { fetch } = {}) {
  const reader = createCatalogReader({ url: starter.marketplace, fetch });
  const directory = await mkdtemp(path.join(tmpdir(), 'bitakit-starter-'));
  const remove = () => rm(directory, { recursive: true, force: true });
  try {
    const archive = path.join(directory, 'starter.tgz');
    const hash = createHash('sha256');
    await pipeline(
      await reader.file(starter.id, starter.version, starter.artifact.path),
      new Transform({
        transform(chunk, _encoding, done) {
          hash.update(chunk);
          done(null, chunk);
        },
      }),
      createWriteStream(archive),
    );
    if (hash.digest('hex') !== starter.artifact.sha256)
      throw new Error(
        `The archive of ${starter.id} ${starter.version} does not match its SHA-256, so it was not unpacked. Try again; if it stays, tell the marketplace.`,
      );
    const files = await readStarter(archive);
    const example = files.some((file) => file.path === setupFile)
      ? await starterText(archive, setupFile)
      : undefined;
    return { archive, files, example, questions: setupQuestions(example ?? ''), remove };
  } catch (error) {
    await remove();
    throw error;
  }
}

const unquoted = (value) => {
  const text = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(text);
  // An unquoted value ends at a comment.
  return quoted ? quoted[2] : text.replace(/\s+#.*$/, '');
};
const variableLine = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/**
 * The setup form a `.env.example` is: one question per variable. The comment lines directly
 * above a variable are its question (the name itself without one), the value after `=` its
 * example, and `secret` says that the answer should not show while it is typed.
 */
export function setupQuestions(text) {
  const questions = [];
  let comment = [];
  for (const line of text.split(/\r?\n/)) {
    const variable = variableLine.exec(line);
    if (variable) {
      const name = variable[1];
      questions.push({
        name,
        question: comment.join(' ') || name,
        example: unquoted(variable[2]),
        secret:
          !/^(NEXT_PUBLIC_|VITE_|PUBLIC_)/.test(name) &&
          /(SECRET|TOKEN|PASSWORD|PRIVATE|KEY)/.test(name),
      });
      comment = [];
    } else if (/^\s*#/.test(line)) comment.push(line.replace(/^\s*#+\s?/, '').trim());
    else comment = [];
  }
  return questions;
}

const envValue = (value) =>
  /^[A-Za-z0-9_./:@%+,=-]*$/.test(value)
    ? value
    : `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n')}"`;

/**
 * The `.env.local` for a new app: the `.env.example` text with each answered variable's value
 * filled in. Comments and unanswered variables stay as they are.
 */
export function setupText(example, answers = {}) {
  return example
    .split(/\r?\n/)
    .map((line) => {
      const name = variableLine.exec(line)?.[1];
      return name && typeof answers[name] === 'string' && answers[name] !== ''
        ? `${name}=${envValue(answers[name])}`
        : line;
    })
    .join('\n');
}

/** The lockfiles of each package manager; a starter's own may be another one's. */
const lockfiles = {
  npm: ['package-lock.json', 'npm-shrinkwrap.json'],
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
  bun: ['bun.lock', 'bun.lockb'],
};

/**
 * Makes the project at `plan.target` from a starter (`plan.starter`, with its `download` when the
 * archive is here already): unpacks the archive, names the package after the folder, writes
 * `.env.local` from the answers (`plan.starter.answers`; the example values without them),
 * removes the lockfiles of other package managers, brings a BitaKit app's agent rules and skill
 * to this release and installs.
 */
export async function createStarterApp(
  plan,
  { run, fetch, packagesDir, useLocalPackages, install = plan.install } = {},
) {
  const { answers } = plan.starter;
  // The command downloads first, to ask the archive's questions; other callers download here.
  const download = plan.starter.download ?? (await downloadStarter(plan.starter, { fetch }));
  try {
    await mkdir(plan.target, { recursive: true });
    await unpackStarter(download.archive, plan.target);
  } finally {
    if (!plan.starter.download) await download.remove();
  }
  const at = (file) => path.join(plan.target, file);

  const manifestFile = at('package.json');
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  manifest.name = plan.name;
  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  // The answers may be keys: only the person who created the app reads the file.
  if (download.example !== undefined)
    await writeFile(at('.env.local'), setupText(download.example, answers), { mode: 0o600 });
  for (const [manager, files] of Object.entries(lockfiles))
    if (manager !== plan.packageManager)
      for (const file of files) await rm(at(file), { force: true });

  await refreshAgentFiles(plan.target, manifest);
  // Unpublished BitaKit packages from local tarballs, as for a generated app.
  if (packagesDir) await useLocalPackages(plan.target, packagesDir);
  if (install) await run(plan.packageManager, ['install'], plan.target);
  return plan.target;
}

/**
 * A BitaKit app's agent files at this release: the BitaKit block of `AGENTS.md`, the import in
 * `CLAUDE.md` and the app-authoring skill (an edited copy stays). An app without BitaKit, or
 * without a framework BitaKit knows, is left as it is.
 */
async function refreshAgentFiles(target, manifest) {
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
  if (!dependencies['@bitakit/core']) return;
  const framework = dependencies.next
    ? 'next'
    : dependencies['@tanstack/react-start'] || dependencies['@tanstack/react-router']
      ? 'tanstack'
      : undefined;
  const rules = await projectAgentRules({ root: target, manifest, framework });
  if (!rules) return;
  const read = (file) => readFile(path.join(target, file), 'utf8').catch(() => undefined);
  const agents = await read('AGENTS.md');
  const next = agents?.includes(agentRulesBegin)
    ? (refreshAgentRules(agents, rules) ?? agents)
    : agents === undefined
      ? rules
      : `${agents.trimEnd()}\n\n${rules}`;
  if (next !== agents) await writeFile(path.join(target, 'AGENTS.md'), next);
  const claude = await read('CLAUDE.md');
  const imported = claudeFileFor(claude);
  if (imported !== claude) await writeFile(path.join(target, 'CLAUDE.md'), imported);
  await writeAppDevelopmentSkills(target, { update: true });
}
